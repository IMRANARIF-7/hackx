"""The referee: plain code, no AI.

The LLM agents propose; the referee decides. It enforces the fair minimum
(rule 2), blocks slot clashes and "won't do" jobs (rules 6 and 9), computes
the deal zone and settles it (price rules), owns the slot locks in the
schedule table, and screens job posts for safety before they may enter
negotiation. The safety screen is the one place the referee asks Claude,
and even there a keyword check decides when Claude is unavailable.
"""

from __future__ import annotations

from typing import Any, Mapping

import re

from agents.llm import ask_claude_json
from backend.db import Database
from backend.fair_pay import fair_min, round_up_to_10, worker_job_range
from backend.matching import distance_km

Row = Mapping[str, Any]

SKILL_ORDER: dict[str, int] = {"unskilled": 0, "helper": 1, "skilled": 2}


class SlotClash(ValueError):
    """Raised when a slot is already confirmed or locked for that time."""


# --- fair pay for a specific worker/job pair ---------------------------------


def job_end_time(job: Row) -> str:
    """Job end as HH:MM, derived from hours when ``end_time`` is missing."""
    if job.get("end_time"):
        return job["end_time"]
    h, m = map(int, job["start_time"].split(":"))
    total = h * 60 + m + round(float(job["hours"]) * 60)
    return f"{total // 60:02d}:{total % 60:02d}"


def brings_own_equipment(job: Row, worker: Row) -> bool:
    """True when the customer provides no tools and the worker has some."""
    return not job.get("tools_provided", 1) and bool(worker.get("tools"))


def job_fair_min(job: Row, worker: Row) -> int:
    """Fair minimum for this worker doing this job (rupees).

    Uses the job's required skill level (what the work is), its hardship
    tags, the travel distance from the worker's base, and whether the
    worker must bring their own equipment.
    """
    return fair_min(
        hours=float(job["hours"]),
        skill=job["skill_level"],
        hardship=job.get("hardship") or [],
        travel_km=distance_km(worker, job),
        own_equipment=brings_own_equipment(job, worker),
    )


# --- checks -------------------------------------------------------------------


def check_offer(
    price: float,
    job: Row,
    worker: Row,
    db: Database | None = None,
) -> dict[str, Any]:
    """Decide whether a proposed price for this worker/job pair may stand.

    Blocks when the price is below the fair minimum, when the job type is on
    the worker's "won't do" list, or (when ``db`` is given) when the job's
    time clashes with a confirmed or locked slot in the worker's schedule.
    Returns ``{"status", "reason", "fair_min"}``.
    """
    floor = job_fair_min(job, worker)

    if price < floor:
        return {
            "status": "blocked",
            "reason": f"Rs {_rs(price)} is below the fair minimum Rs {floor}",
            "fair_min": floor,
        }

    if job.get("job_type") in (worker.get("wont_do") or []):
        return {
            "status": "blocked",
            "reason": f"{worker.get('name', worker['id'])} does not take {job['job_type']} jobs",
            "fair_min": floor,
        }

    if db is not None and job.get("date") and job.get("start_time"):
        clash = find_clash(db, worker["id"], job["date"], job["start_time"], job_end_time(job))
        if clash:
            return {
                "status": "blocked",
                "reason": (
                    f"Time clashes with a {clash['status']} slot "
                    f"{clash['start_time']}-{clash['end_time']} ({clash['title']})"
                ),
                "fair_min": floor,
            }

    return {"status": "passed", "reason": f"Rs {_rs(price)} meets the fair minimum Rs {floor}", "fair_min": floor}


def deal_zone(worker: Row, job: Row) -> tuple[int, int] | None:
    """Return ``(low, high)``: worker's lowest to customer's max, or None if empty."""
    floor = job_fair_min(job, worker)
    _, low = worker_job_range(
        worker["ask_per_hour"], worker["lowest_per_hour"], float(job["hours"]), floor
    )
    high = int(job["max_fee"])
    if low > high:
        return None
    return low, high


def settle(low: float, high: float) -> int:
    """Middle of the deal zone, rounded up to 10."""
    return round_up_to_10((low + high) / 2)


def gap_advice(worker: Row, job: Row) -> str:
    """Short suggestion for closing the gap when there is no deal zone.

    Returns an empty string when a deal zone exists.
    """
    floor = job_fair_min(job, worker)
    _, low = worker_job_range(
        worker["ask_per_hour"], worker["lowest_per_hour"], float(job["hours"]), floor
    )
    high = int(job["max_fee"])
    gap = low - high
    if gap <= 0:
        return ""

    first = f"Raise max by Rs {gap}"
    if floor > high:
        first += f" (fair minimum is Rs {floor})"
    parts: list[str] = [first]

    if low > floor:
        # The worker's own rate, not fair pay, is the binding floor: a rate
        # cut can help as long as it would not dip below the fair minimum.
        hours = float(job["hours"])
        per_hour = int(-(-gap // hours))  # ceil
        if low - per_hour * hours >= floor:
            parts.append(f"or the worker lowers his rate by Rs {per_hour}/hr")

    worker_level = SKILL_ORDER.get(worker.get("skill_level", ""), 0)
    job_level = SKILL_ORDER.get(job.get("skill_level", ""), 0)
    if worker_level > job_level:
        parts.append(f"or choose a {job['skill_level']}-level worker")

    return ", ".join(parts)


# --- slot locks ---------------------------------------------------------------


def overlaps(start_a: str, end_a: str, start_b: str, end_b: str) -> bool:
    """True when two HH:MM ranges overlap (touching ends do not)."""
    return start_a < end_b and end_a > start_b


def find_clash(db: Database, worker_id: str, date: str, start: str, end: str) -> dict[str, Any] | None:
    """First confirmed or locked slot overlapping the given time, if any."""
    for slot in db.worker_schedule(worker_id, date):
        if slot["status"] in ("confirmed", "locked") and overlaps(start, end, slot["start_time"], slot["end_time"]):
            return slot
    return None


def is_locked(db: Database, worker_id: str, date: str, start: str, end: str) -> bool:
    """True when the worker already has a confirmed or locked slot in that time."""
    return find_clash(db, worker_id, date, start, end) is not None


def lock_slot(
    db: Database,
    worker_id: str,
    date: str,
    start: str,
    end: str,
    deal_id: str,
    title: str = "Locked by deal",
    job_id: str | None = None,
    area: str | None = None,
    price: float = 0,
) -> str:
    """Lock a time slot for a deal (rule 6). Returns the schedule row id.

    Raises ``SlotClash`` if the time is already confirmed or locked.
    """
    clash = find_clash(db, worker_id, date, start, end)
    if clash:
        raise SlotClash(
            f"{worker_id} already has a {clash['status']} slot "
            f"{clash['start_time']}-{clash['end_time']} on {date}"
        )
    return db.insert_schedule({
        "worker_id": worker_id, "date": date, "start_time": start, "end_time": end,
        "title": title, "area": area, "price": price, "status": "locked",
        "job_id": job_id, "deal_id": deal_id,
    })


def unlock_slot(db: Database, deal_id: str) -> int:
    """Remove locked slots belonging to a deal (on cancel/expiry). Returns count."""
    cur = db.conn.execute(
        "DELETE FROM schedule WHERE deal_id = ? AND status = 'locked'", (deal_id,)
    )
    db.conn.commit()
    return cur.rowcount


def confirm_slot(db: Database, deal_id: str) -> int:
    """Turn a deal's locked slot into a confirmed one after both say yes."""
    cur = db.conn.execute(
        "UPDATE schedule SET status = 'confirmed' WHERE deal_id = ? AND status = 'locked'",
        (deal_id,),
    )
    db.conn.commit()
    return cur.rowcount


# --- job safety screen --------------------------------------------------------

# (pattern, reason) pairs for the rule-based fallback. Case-insensitive.
SUSPICIOUS_PATTERNS: list[tuple[str, str]] = [
    (r"\b(come|arrive|work)\s+alone\b", "asks the worker to come alone"),
    (r"\balone\b.*\b(night|late|midnight)\b|\b(night|late|midnight)\b.*\balone\b",
     "asks the worker to be alone at night"),
    (r"\bpay(ment)?\s+(you\s+)?(later|afterwards|next\s+(week|month))\b|\bpaid\s+later\b",
     "payment is deferred instead of paid on the day"),
    (r"\b(cnic|nic\s*number|id\s*card|identity\s*card|passport|shanakhti)\b",
     "asks for ID card details"),
    (r"\b(registration|security|joining)\s+fee\b|\b(pay|send|deposit)\b.{0,30}\b(upfront|in\s+advance|first)\b"
     r"|\badvance\b.{0,20}\b(fee|payment|money|deposit)\b|\bsend\s+(money|rs\.?\s*\d+)\b",
     "asks the worker for money upfront"),
    (r"\b(bank\s+(account|details)|account\s+number|otp|atm\s+pin|easypaisa\s+pin|jazzcash\s+pin)\b",
     "asks for bank or payment credentials"),
    (r"\b(live|main|high\s+voltage)\s+(wire|wires|line|cable|electric)\b"
     r"|\bno\s+(electrician|safety|harness|helmet|training|experience)\s+(needed|required|necessary)\b"
     r"|\bclimb\b.{0,20}\b(pole|tower|roof)\b.{0,30}\b(no|without)\b",
     "dangerous work without the right skill or safety gear"),
    (r"\b(don'?t|do\s+not)\s+tell\s+anyone\b|\bkeep\s+(it|this)\s+(secret|quiet)\b|\bsecret(ly)?\b",
     "asks the worker to keep the job secret"),
    (r"\bbring\s+(your\s+)?(phone|sim|password)\b|\bhand\s+over\s+(your\s+)?(phone|cnic)\b",
     "asks for the worker's phone or SIM"),
]

SAFETY_SYSTEM_PROMPT = """You screen job posts for a non-profit platform that finds daily-wage work
for labourers in Lahore. Flag a post as unsafe or suspicious when it, for example:
- asks the worker to come alone, at night, or to an unknown private place
- promises to pay later rather than on the day
- asks for ID card (CNIC) numbers, passport, bank details, OTPs or PINs
- asks the worker to pay money upfront (fees, deposits, registration)
- describes clearly dangerous work (live wiring, heights, gas) without the right skill or safety gear
- asks for secrecy, or anything that looks like trafficking, fraud or exploitation
Ordinary jobs (painting, plumbing, loading, cleaning, gardening, cooking) with a
clear time, place and pay on the day are safe.
Reply with only a JSON object: {"flag": true|false, "reason": "<one short sentence>"}."""


def keyword_safety_check(job_text: str) -> dict[str, Any]:
    """Rule-based safety screen. Returns ``{"flag", "reason", "source"}``."""
    text = re.sub(r"\s+", " ", job_text.lower())
    hits = [reason for pattern, reason in SUSPICIOUS_PATTERNS
            if re.search(pattern, text, flags=re.IGNORECASE)]
    if hits:
        return {"flag": True, "reason": "Post " + "; ".join(dict.fromkeys(hits)), "source": "keywords"}
    return {"flag": False, "reason": "No suspicious signs found", "source": "keywords"}


def check_job_safety(job_text: str, use_llm: bool = True) -> dict[str, Any]:
    """Flag unsafe or suspicious job posts. Returns ``{"flag", "reason", "source"}``.

    A keyword hit always flags the post (code decides). Otherwise Claude is
    asked, with the 20 s timeout and 1 retry from ``agents.llm``; if Claude
    is unavailable or answers badly, the keyword verdict stands.
    """
    text = (job_text or "").strip()
    if not text:
        return {"flag": True, "reason": "Empty job description", "source": "keywords"}

    verdict = keyword_safety_check(text)
    if verdict["flag"] or not use_llm:
        return verdict

    answer = ask_claude_json(SAFETY_SYSTEM_PROMPT, f"Job post:\n{text}", max_tokens=200)
    if answer is None or not isinstance(answer.get("flag"), bool):
        return verdict
    reason = str(answer.get("reason") or "").strip() or (
        "Flagged by safety review" if answer["flag"] else "No suspicious signs found")
    return {"flag": answer["flag"], "reason": reason[:300], "source": "claude"}


def job_text_for_safety(job: Row) -> str:
    """The text of a job row that the safety screen reads."""
    return " ".join(str(job.get(k) or "") for k in ("description", "job_type", "area")).strip()


def screen_job(db: Database, job: Row, run_id: str, use_llm: bool = True) -> dict[str, Any]:
    """Run the safety screen on a job before it may enter negotiation.

    A flagged job is set to status ``held`` and a ``system`` message is
    written to agent_log saying it is held for NGO review. Returns the
    verdict with an added ``"held"`` boolean.
    """
    verdict = check_job_safety(job_text_for_safety(job), use_llm=use_llm)
    if verdict["flag"]:
        db.update_job(job["id"], status="held")
        db.log_message({
            "run_id": run_id,
            "from": "referee",
            "to": f"customer:{job['customer_id']}",
            "type": "system",
            "job_id": job["id"],
            "status": "blocked",
            "text": f"Job {job['id']} held for NGO review: {verdict['reason']}. It will not be sent to workers.",
        })
    return {**verdict, "held": verdict["flag"]}


def _rs(price: float) -> str:
    """Format rupees without a trailing .0."""
    return str(int(price)) if float(price).is_integer() else f"{price:.2f}"
