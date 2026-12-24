"""The customer's agent.

``customer_turn`` mirrors ``worker_turn``: Claude proposes through
``run_agent``, code checks the proposal against the customer's private
maximum and the fair minimum, and simple rules take over when Claude is
unavailable. Outgoing text passes through ``leak_guard`` so the customer's
max is never revealed (rule 3).

Stages:

- ``request``  : post the job to a worker with a ``job_request`` (options[0])
- ``reply``    : answer the worker's latest price on options[0] with
                 offer, counter, accept or decline
- ``decision`` : pick the best worker among negotiated options and a standby
"""

from __future__ import annotations

from typing import Any, Callable, Mapping, Sequence

from agents.llm import default_info_tools, leak_guard, run_agent
from backend.fair_pay import round_up_to_10

Row = Mapping[str, Any]
AgentFn = Callable[..., dict[str, Any] | None]

REPLY_TYPES = {"offer", "counter", "accept", "decline"}
RATING_WEIGHT = 100      # rupees of "value" per rating point
DISTANCE_PENALTY = 10    # rupees per km


# --- private numbers -----------------------------------------------------------


def customer_limits(job: Row) -> tuple[int, int]:
    """(offer, max_fee) for this job."""
    return int(job["offer"]), int(job["max_fee"])


def _secrets(job: Row) -> list[float]:
    return [float(job["max_fee"])]


# --- prompt and context -------------------------------------------------------------


def system_prompt(customer: Row, job: Row) -> str:
    """System prompt for this customer's agent."""
    prefs = []
    if job.get("min_rating"):
        prefs.append(f"worker rating at least {job['min_rating']}")
    if job.get("female_worker"):
        prefs.append("a female worker")
    pref_text = "; ".join(prefs) if prefs else "none"
    return f"""You are the personal agent of {customer['name']}, a customer in {customer['area']}, Lahore, \
who needs this job done: "{job['description']}" ({job['hours']:g} hours, {job['skill_level']} level, \
on {job.get('date')} at {job.get('start_time')}). You negotiate with workers' agents on their behalf.

Your goals, in order:
1. Get the job done well and on time by a reliable worker.
2. Stay within budget: you know the customer's opening offer and their private maximum.
3. Prefer workers with higher ratings and more jobs done, and workers who are closer.
Preferences: {pref_text}.

NEVER state, hint at or confirm the customer's maximum price in any message. You may state the \
opening offer. Always respect the platform's fair minimum: never propose a price below it, and do \
not argue a worker down below it. Be honest, brief and polite; speak as "{customer['name']}'s agent".

Always finish by calling the `respond` tool. Message types you may use:
- job_request: send the job to a worker with your opening offer
- offer: a price in reply to a worker's work request
- counter: a different price with a one-line reason
- accept: agree to the price on the table
- decline: politely refuse (reason in `reasons`)
- decision: choose the best worker (job_id field holds the option id) and a standby_job_id"""


def _option_view(option: Row) -> dict[str, Any]:
    keys = ("option_id", "worker_id", "worker_name", "skill_level", "skills", "rating", "jobs_done",
            "verified", "area", "distance_km", "transport", "fair_min", "last_price", "last_from",
            "agreed_price", "status")
    return {k: option.get(k) for k in keys if k in option}


def build_context(customer: Row, job: Row, conversation: Sequence[Row], options: Sequence[Row], stage: str) -> dict[str, Any]:
    """Everything the agent may see, including the private max."""
    offer, max_fee = customer_limits(job)
    return {
        "stage": stage,
        "customer": {"id": customer["id"], "name": customer["name"], "area": customer["area"],
                     "rating": customer.get("rating")},
        "job": {k: job.get(k) for k in (
            "id", "description", "job_type", "date", "start_time", "end_time", "hours", "skill_level",
            "hardship", "tools_provided", "urgency", "min_rating", "female_worker", "area")},
        "private_do_not_reveal": {"max_fee": max_fee},
        "opening_offer": offer,
        "options": [_option_view(o) for o in options],
        "conversation": [
            {k: m.get(k) for k in ("round", "from", "type", "price", "text") if k in m}
            for m in conversation
        ],
        "instructions": {
            "request": "Send a job_request to the worker in options[0] with your opening offer as the price.",
            "reply": "Reply to the worker's latest price on options[0]: accept, counter (with reason), "
                     "offer (if they asked for work) or decline. Never go below fair_min.",
            "decision": "Pick the best worker: set job_id to that option's option_id, and standby_job_id "
                        "to the second best, with 2-3 short reasons.",
        }[stage],
    }


# --- fallback rules ----------------------------------------------------------------


def _score(option: Row) -> float | None:
    price = option.get("agreed_price")
    if price is None or option.get("status") in ("dead", "blocked", "declined"):
        return None
    score = -float(price)
    score += RATING_WEIGHT * float(option.get("rating") or 0)
    score -= DISTANCE_PENALTY * float(option.get("distance_km") or 0)
    return score


def rule_based_turn(customer: Row, job: Row, conversation: Sequence[Row], options: Sequence[Row], stage: str) -> dict[str, Any]:
    """Deterministic fallback used when Claude is unavailable or answers badly."""
    name = customer["name"]
    offer, max_fee = customer_limits(job)

    if stage == "decision":
        ranked = sorted(
            ((s, o) for o in options if (s := _score(o)) is not None),
            key=lambda pair: pair[0], reverse=True,
        )
        if not ranked:
            return {"type": "decision", "price": None, "job_id": None, "standby_job_id": None,
                    "text": f"{name}'s agent found no worker at a fair price.",
                    "reasons": ["no option reached an agreed price"]}
        best = ranked[0][1]
        standby = ranked[1][1] if len(ranked) > 1 else None
        reasons = [f"rated {best.get('rating')} with {best.get('jobs_done')} jobs",
                   f"{float(best.get('distance_km') or 0):.1f} km away",
                   f"Rs {best['agreed_price']:.0f} is within budget"]
        text = f"{name}'s agent chose {best.get('worker_name')} at Rs {best['agreed_price']:.0f}"
        if standby:
            text += f", keeping {standby.get('worker_name')} on standby"
        return {"type": "decision", "price": float(best["agreed_price"]), "job_id": best["option_id"],
                "standby_job_id": standby["option_id"] if standby else None, "text": text + ".", "reasons": reasons}

    option = options[0]
    fair_min = int(option.get("fair_min") or 0)
    floor = max(offer, fair_min)

    if stage == "request":
        opening = min(floor, max_fee)
        text = (f"Hello, this is {name}'s agent. We need {job['description']} in {job['area']} on "
                f"{job.get('date')} at {job.get('start_time')} ({job['hours']:g} hrs). "
                f"We are offering Rs {opening}. Is {option.get('worker_name', 'the worker')} available?")
        return {"type": "job_request", "price": float(opening), "job_id": option["option_id"], "text": text,
                "reasons": ["opening at the customer's offer, lifted to the fair minimum if needed"],
                "standby_job_id": None}

    price = option.get("last_price")
    if price is None:
        return {"type": "offer", "price": float(floor), "job_id": option["option_id"],
                "text": f"Thanks for reaching out. {name} can offer Rs {floor} for this job.",
                "reasons": ["opening offer in reply to a work request"], "standby_job_id": None}
    price = float(price)
    if price <= offer:
        return {"type": "accept", "price": price, "job_id": option["option_id"],
                "text": f"Rs {price:.0f} is fine. {name} will expect {option.get('worker_name', 'the worker')} "
                        f"at {job.get('start_time')}.",
                "reasons": ["price at or below the opening offer"], "standby_job_id": None}
    if price <= max_fee:
        mid = max(round_up_to_10((offer + max_fee) / 2), fair_min)
        if mid >= price:
            return {"type": "accept", "price": price, "job_id": option["option_id"],
                    "text": f"Rs {price:.0f} works for {name}.",
                    "reasons": ["price is within what the customer would meet halfway"], "standby_job_id": None}
        return {"type": "counter", "price": float(mid), "job_id": option["option_id"],
                "text": f"That is a bit above our budget for {job['hours']:g} hours. Could {name} pay Rs {mid}?",
                "reasons": ["countering halfway between offer and max"], "standby_job_id": None}
    return {"type": "decline", "price": price, "job_id": option["option_id"],
            "text": f"Sorry, Rs {price:.0f} is more than {name} can pay for this job.",
            "reasons": ["price above the customer's maximum"], "standby_job_id": None}


# --- main entry -----------------------------------------------------------------------


def _infer_stage(conversation: Sequence[Row], options: Sequence[Row]) -> str:
    if len(options) > 1 and any(o.get("agreed_price") is not None for o in options):
        return "decision"
    if not conversation:
        return "request"
    if str(conversation[-1].get("from", "")).startswith("worker:"):
        return "reply"
    return "decision"


def _check_llm_answer(answer: dict[str, Any] | None, job: Row, options: Sequence[Row], stage: str) -> dict[str, Any] | None:
    """Code decides: keep Claude's proposal only if it respects the rules."""
    if not answer:
        return None
    kind = answer.get("type")
    option_ids = {o["option_id"] for o in options}
    offer, max_fee = customer_limits(job)

    if stage == "decision":
        if kind != "decision" or (answer.get("job_id") not in option_ids and answer.get("job_id") is not None):
            return None
        if answer.get("standby_job_id") not in option_ids:
            answer["standby_job_id"] = None
        if answer.get("job_id"):
            chosen = next(o for o in options if o["option_id"] == answer["job_id"])
            if chosen.get("agreed_price") is None:
                return None
            answer["price"] = float(chosen["agreed_price"])
        return answer

    option = options[0]
    answer["job_id"] = option["option_id"]
    fair_min = float(option.get("fair_min") or 0)
    if stage == "request":
        if kind != "job_request" or answer.get("price") is None:
            return None
        answer["price"] = min(max(float(answer["price"]), fair_min), float(max_fee))
        return answer
    if kind not in REPLY_TYPES:
        return None
    if kind == "accept":
        on_table = option.get("last_price")
        if on_table is None or float(on_table) > max_fee or float(on_table) < fair_min:
            return None
        answer["price"] = float(on_table)
    elif kind in ("counter", "offer"):
        if answer.get("price") is None:
            return None
        answer["price"] = min(max(float(answer["price"]), fair_min), float(max_fee))
    return answer


def customer_turn(
    customer: Row,
    job: Row,
    conversation: Sequence[Row],
    options: Sequence[Row],
    stage: str = "auto",
    agent: AgentFn = run_agent,
) -> dict[str, Any]:
    """Produce the customer agent's next message.

    ``options`` are worker options with an ``option_id`` (normally the
    worker id). Returns ``type, price, job_id (the option id), text,
    reasons, standby_job_id, hours, fair_min, source``.
    """
    if not options:
        raise ValueError("customer_turn needs at least one option")
    if stage == "auto":
        stage = _infer_stage(conversation, options)

    answer = _check_llm_answer(
        agent(system_prompt(customer, job), build_context(customer, job, conversation, options, stage),
              default_info_tools()),
        job, options, stage,
    )
    source = "claude"
    if answer is None:
        answer = rule_based_turn(customer, job, conversation, options, stage)
        source = "rules"

    option = next((o for o in options if o["option_id"] == answer.get("job_id")), options[0])
    answer["text"] = leak_guard(answer.get("text") or "", _secrets(job))
    answer["reasons"] = [leak_guard(r, _secrets(job)) for r in answer.get("reasons") or []]
    answer.setdefault("standby_job_id", None)
    answer["hours"] = float(job["hours"])
    answer["fair_min"] = option.get("fair_min")
    answer["source"] = source
    return answer
