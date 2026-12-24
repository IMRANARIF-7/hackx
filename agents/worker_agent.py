"""The worker's agent.

``worker_turn`` asks Claude (through ``agents.llm.run_agent``) what the
worker's agent should say next, checks the answer against the worker's
private limits in code, and falls back to simple rules when Claude is
unavailable. Outgoing text always passes through ``leak_guard`` so the
worker's lowest price is never revealed (rule 3).

Stages (the engine passes one explicitly; "auto" infers it):

- ``request``  : open a thread with a ``work_request`` (gap fill) for options[0]
- ``reply``    : answer the customer's latest price on options[0] with
                 offer (a quote), counter, accept or decline
- ``decision`` : pick the best of several negotiated options and a standby
"""

from __future__ import annotations

from typing import Any, Callable, Mapping, Sequence

from agents.llm import default_info_tools, leak_guard, run_agent
from backend.fair_pay import worker_job_range

Row = Mapping[str, Any]
AgentFn = Callable[..., dict[str, Any] | None]

REPLY_TYPES = {"offer", "counter", "accept", "decline"}
TEACH_BONUS = 150        # rupees of "value" for a job that teaches his trade
DISTANCE_PENALTY = 20    # rupees per km
HEAVY_PENALTY = 100      # rupees for heavy/dirty/height work


# --- private numbers ------------------------------------------------------------


def worker_limits(worker: Row, option: Row) -> tuple[int, int]:
    """(ask_total, lowest_total) for this worker on this option's job."""
    return worker_job_range(
        worker["ask_per_hour"], worker["lowest_per_hour"],
        float(option["hours"]), int(option.get("fair_min") or 0),
    )


def _secrets(worker: Row, options: Sequence[Row]) -> list[float]:
    """Numbers that must never appear in outgoing text."""
    secrets = [float(worker["lowest_per_hour"])]
    for opt in options:
        secrets.append(float(worker_limits(worker, opt)[1]))
    return secrets


# --- prompt and context -------------------------------------------------------------


def system_prompt(worker: Row) -> str:
    """System prompt for this worker's agent."""
    learning = worker.get("learning") or "nothing in particular"
    return f"""You are the personal work agent of {worker['name']}, a {worker['skill_level']} daily-wage \
worker in {worker['area']}, Lahore. You negotiate with customers' agents on his behalf.

Your goals, in order:
1. Fill the gap between what he has earned today and his daily target of Rs {worker['daily_target']}.
2. Get fair pay: never go below the platform's fair minimum, and aim for his usual rate.
3. Keep travel low: he moves by {worker.get('transport') or 'bus'}, so far jobs cost him time and money.
4. Prefer jobs that teach the trade he is learning: {learning}.

You know his asking price and his lowest acceptable price privately. NEVER state, hint at or \
confirm his lowest price in any message, and never say what the fair minimum "lets" you accept. \
Quote his asking price openly if useful. Be honest, brief and polite; speak as "{worker['name']}'s agent". \
Never accept a job type on his "won't do" list: {worker.get('wont_do') or []}.

Always finish by calling the `respond` tool. Message types you may use:
- work_request: open a conversation about a job (include your quoted price)
- offer: your quote in reply to a customer's job request
- counter: a different price with a one-line reason (heavy work, far away, his usual rate)
- accept: agree to the price on the table
- decline: politely refuse (reason in `reasons`)
- decision: choose the best job_id among several negotiated options, and a standby_job_id"""


def _option_view(option: Row) -> dict[str, Any]:
    keys = ("job_id", "customer_id", "customer_name", "description", "job_type", "area",
            "distance_km", "hours", "date", "start_time", "end_time", "skill_level", "hardship",
            "fair_min", "teaches_trade", "last_price", "last_from", "agreed_price", "status")
    return {k: option.get(k) for k in keys if k in option}


def build_context(worker: Row, conversation: Sequence[Row], options: Sequence[Row], stage: str) -> dict[str, Any]:
    """Everything the agent may see, including private limits."""
    private = {
        opt["job_id"]: dict(zip(("ask_total", "lowest_total"), worker_limits(worker, opt)))
        for opt in options
    }
    return {
        "stage": stage,
        "worker": {
            "id": worker["id"], "name": worker["name"], "skill_level": worker["skill_level"],
            "learning": worker.get("learning"), "area": worker["area"],
            "transport": worker.get("transport"), "rating": worker.get("rating"),
            "jobs_done": worker.get("jobs_done"), "daily_target": worker.get("daily_target"),
            "earned_today": worker.get("earned_today"), "gap_to_target": worker.get("gap_to_target"),
            "free_slot": worker.get("free_slot"),
        },
        "private_do_not_reveal": {
            "ask_per_hour": worker["ask_per_hour"], "lowest_per_hour": worker["lowest_per_hour"],
            "per_job": private,
        },
        "options": [_option_view(o) for o in options],
        "conversation": [
            {k: m.get(k) for k in ("round", "from", "type", "price", "text") if k in m}
            for m in conversation
        ],
        "instructions": {
            "request": "Send a work_request for options[0] with your quoted total price for the whole job.",
            "reply": "Reply to the customer's latest price on options[0]: accept, counter (with reason), "
                     "offer (if they asked for a quote) or decline.",
            "decision": "Pick the best option (job_id) and a standby_job_id, with 2-3 short reasons.",
        }[stage],
    }


# --- fallback rules -------------------------------------------------------------


def _counter_reason(option: Row, distance_km: float) -> str:
    hardship = set(option.get("hardship") or [])
    if "heavy" in hardship:
        return "it is heavy work"
    if hardship & {"dirty", "height"}:
        return "it is dirty or high work"
    if distance_km > 5:
        return f"it is a {distance_km:.0f} km trip"
    return f"that is his usual rate for {option['hours']:g} hours"


def _score(option: Row) -> float | None:
    price = option.get("agreed_price")
    if price is None or option.get("status") in ("dead", "blocked", "declined"):
        return None
    score = float(price)
    if option.get("teaches_trade"):
        score += TEACH_BONUS
    score -= DISTANCE_PENALTY * float(option.get("distance_km") or 0)
    if set(option.get("hardship") or []) & {"heavy", "dirty", "height"}:
        score -= HEAVY_PENALTY
    return score


def rule_based_turn(worker: Row, conversation: Sequence[Row], options: Sequence[Row], stage: str) -> dict[str, Any]:
    """Deterministic fallback used when Claude is unavailable or answers badly."""
    name = worker["name"]
    if stage == "decision":
        ranked = sorted(
            ((s, o) for o in options if (s := _score(o)) is not None),
            key=lambda pair: pair[0], reverse=True,
        )
        if not ranked:
            return {"type": "decision", "price": None, "job_id": None, "standby_job_id": None,
                    "text": f"{name}'s agent found no fair offer for this slot.",
                    "reasons": ["no option reached a fair price"]}
        best = ranked[0][1]
        standby = ranked[1][1] if len(ranked) > 1 else None
        reasons = [f"Rs {best['agreed_price']:.0f} is fair pay"]
        if best.get("teaches_trade"):
            reasons.append(f"teaches {worker.get('learning')}")
        reasons.append(f"{float(best.get('distance_km') or 0):.1f} km away")
        text = f"{name}'s agent chose {best.get('description') or best['job_id']} at Rs {best['agreed_price']:.0f}"
        if standby:
            text += f", keeping {standby.get('description') or standby['job_id']} on standby"
        return {"type": "decision", "price": float(best["agreed_price"]), "job_id": best["job_id"],
                "standby_job_id": standby["job_id"] if standby else None, "text": text + ".", "reasons": reasons}

    option = options[0]
    ask, lowest = worker_limits(worker, option)
    distance = float(option.get("distance_km") or 0)
    hours = float(option["hours"])

    if stage == "request":
        slot = worker.get("free_slot") or {}
        when = f"from {slot.get('start')} today" if slot.get("start") else "this afternoon"
        text = (f"Hello, this is {name}'s agent. {name} ({worker['skill_level']}, rated {worker.get('rating')}) "
                f"is free {when} and about {distance:.0f} km away. He can do your "
                f"{option.get('description') or option.get('job_type')} ({hours:g} hrs) for Rs {ask}.")
        return {"type": "work_request", "price": float(ask), "job_id": option["job_id"], "text": text,
                "reasons": ["opening at his asking price"], "standby_job_id": None}

    # stage == "reply"
    price = option.get("last_price")
    if price is None:
        text = f"{name} can do this {hours:g}-hour job for Rs {ask}."
        return {"type": "offer", "price": float(ask), "job_id": option["job_id"], "text": text,
                "reasons": ["quoting his asking price"], "standby_job_id": None}
    price = float(price)
    if price >= ask:
        return {"type": "accept", "price": price, "job_id": option["job_id"],
                "text": f"Rs {price:.0f} works for {name}. He will be there at {option.get('start_time')}.",
                "reasons": ["price meets his asking rate"], "standby_job_id": None}
    if price >= lowest:
        reason = _counter_reason(option, distance)
        return {"type": "counter", "price": float(ask), "job_id": option["job_id"],
                "text": f"Thank you. {name} would need Rs {ask} for this one, since {reason}.",
                "reasons": [f"inside his range, countering at ask because {reason}"], "standby_job_id": None}
    return {"type": "decline", "price": price, "job_id": option["job_id"],
            "text": f"Sorry, Rs {price:.0f} is below what {name} can take for {hours:g} hours of this work.",
            "reasons": ["below his lowest acceptable price"], "standby_job_id": None}


# --- main entry -----------------------------------------------------------------


def _infer_stage(conversation: Sequence[Row], options: Sequence[Row]) -> str:
    if len(options) > 1 and any(o.get("agreed_price") is not None for o in options):
        return "decision"
    if not conversation:
        return "request"
    last = conversation[-1]
    if str(last.get("from", "")).startswith("customer:"):
        return "reply"
    return "decision"


def _check_llm_answer(answer: dict[str, Any] | None, worker: Row, options: Sequence[Row], stage: str) -> dict[str, Any] | None:
    """Code decides: keep Claude's proposal only if it respects the rules."""
    if not answer:
        return None
    kind = answer.get("type")
    option_ids = {o["job_id"] for o in options}
    if stage == "decision":
        if kind != "decision" or (answer.get("job_id") not in option_ids and answer.get("job_id") is not None):
            return None
        if answer.get("standby_job_id") not in option_ids:
            answer["standby_job_id"] = None
        if answer.get("job_id"):
            chosen = next(o for o in options if o["job_id"] == answer["job_id"])
            if chosen.get("agreed_price") is None:
                return None
            answer["price"] = float(chosen["agreed_price"])
        return answer

    option = options[0]
    answer["job_id"] = option["job_id"]
    ask, lowest = worker_limits(worker, option)
    if stage == "request":
        if kind != "work_request" or answer.get("price") is None:
            return None
        answer["price"] = max(float(answer["price"]), float(lowest))
        return answer
    if kind not in REPLY_TYPES:
        return None
    if kind == "accept":
        on_table = option.get("last_price")
        if on_table is None or float(on_table) < lowest:
            return None
        answer["price"] = float(on_table)
    elif kind in ("counter", "offer"):
        if answer.get("price") is None:
            return None
        answer["price"] = max(float(answer["price"]), float(lowest))
    return answer


def worker_turn(
    worker: Row,
    conversation: Sequence[Row],
    options: Sequence[Row],
    stage: str = "auto",
    agent: AgentFn = run_agent,
) -> dict[str, Any]:
    """Produce the worker agent's next message.

    Returns a dict with ``type, price, job_id, text, reasons, standby_job_id,
    hours, fair_min, source`` where ``source`` is ``"claude"`` or ``"rules"``.
    ``agent`` is injectable so tests never call the API.
    """
    if not options:
        raise ValueError("worker_turn needs at least one option")
    if stage == "auto":
        stage = _infer_stage(conversation, options)

    answer = _check_llm_answer(
        agent(system_prompt(worker), build_context(worker, conversation, options, stage), default_info_tools()),
        worker, options, stage,
    )
    source = "claude"
    if answer is None:
        answer = rule_based_turn(worker, conversation, options, stage)
        source = "rules"

    option = next((o for o in options if o["job_id"] == answer.get("job_id")), options[0])
    answer["text"] = leak_guard(answer.get("text") or "", _secrets(worker, options))
    answer["reasons"] = [leak_guard(r, _secrets(worker, options)) for r in answer.get("reasons") or []]
    answer.setdefault("standby_job_id", None)
    answer["hours"] = float(option["hours"])
    answer["fair_min"] = option.get("fair_min")
    answer["source"] = source
    return answer
