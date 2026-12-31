"""Fair-pay rules for Poori Dihari.

Plain code, no AI. The referee uses ``fair_min`` to block any deal below the
fair floor, and ``explain`` produces the breakdown shown to customers.

Formula (see docs/rules.md):
    fair_min = round_up_to_10(BASE_RATE * max(hours, MIN_HOURS) * skill
                              * (1 + min(sum(hardship), HARDSHIP_CAP)))
               + allowances
"""

from __future__ import annotations

import math
from typing import Iterable

BASE_RATE: float = 192.31
"""Base rupees per hour for unskilled work."""

MIN_HOURS: float = 2.0
"""Every job pays for at least this many hours."""

SKILL_FACTORS: dict[str, float] = {
    "unskilled": 1.0,
    "helper": 1.25,
    "skilled": 1.5,
}

HARDSHIP_WEIGHTS: dict[str, float] = {
    "heavy": 0.20,
    "dirty": 0.20,
    "height": 0.20,
    "weather": 0.10,
    "odd_hours": 0.15,
    "urgent": 0.10,
}

HARDSHIP_CAP: float = 0.5
"""Hardship uplift never exceeds +50%."""

TRAVEL_KM_THRESHOLD: float = 5.0
TRAVEL_ALLOWANCE: int = 100
EQUIPMENT_ALLOWANCE: int = 100


def round_up_to_10(value: float) -> int:
    """Round ``value`` up to the next multiple of 10.

    A tiny epsilon guards against float noise such as 600.0000000001
    being pushed up to 610.
    """
    return int(math.ceil(value / 10 - 1e-9) * 10)


def skill_factor(skill: str) -> float:
    """Return the multiplier for a skill level; raise on unknown input."""
    try:
        return SKILL_FACTORS[skill]
    except KeyError:
        raise ValueError(
            f"unknown skill {skill!r}; expected one of {sorted(SKILL_FACTORS)}"
        ) from None


def hardship_uplift(hardship: Iterable[str]) -> float:
    """Sum the hardship weights, capped at ``HARDSHIP_CAP``.

    Duplicate tags count once. Unknown tags raise ``ValueError`` so a typo
    can never silently lower a worker's fair pay.
    """
    tags = set(hardship)
    unknown = tags - HARDSHIP_WEIGHTS.keys()
    if unknown:
        raise ValueError(
            f"unknown hardship {sorted(unknown)}; expected {sorted(HARDSHIP_WEIGHTS)}"
        )
    return min(sum(HARDSHIP_WEIGHTS[t] for t in tags), HARDSHIP_CAP)


def hours_paid(hours: float) -> float:
    """Hours actually paid for: the job's hours, but never below ``MIN_HOURS``."""
    if hours <= 0:
        raise ValueError("hours must be positive")
    return max(float(hours), MIN_HOURS)


def allowances(travel_km: float = 0, own_equipment: bool = False) -> dict[str, int]:
    """Flat allowances added after rounding, keyed by reason."""
    result: dict[str, int] = {}
    if travel_km > TRAVEL_KM_THRESHOLD:
        result["travel"] = TRAVEL_ALLOWANCE
    if own_equipment:
        result["equipment"] = EQUIPMENT_ALLOWANCE
    return result


def fair_min(
    hours: float,
    skill: str,
    hardship: Iterable[str] = (),
    travel_km: float = 0,
    own_equipment: bool = False,
) -> int:
    """Return the minimum fair price in rupees for a job.

    >>> fair_min(2.5, "helper")
    610
    >>> fair_min(1, "skilled", travel_km=9)
    680
    """
    core = BASE_RATE * hours_paid(hours) * skill_factor(skill) * (1 + hardship_uplift(hardship))
    return round_up_to_10(core) + sum(allowances(travel_km, own_equipment).values())


def worker_job_range(
    ask_per_hour: float,
    lowest_per_hour: float,
    hours: float,
    fair_min_value: int,
) -> tuple[int, int]:
    """Return ``(ask, lowest)`` for a worker on a specific job.

    - ask    = ask_per_hour * hours
    - lowest = max(lowest_per_hour * hours, fair_min)

    Both are rounded up to whole rupees. The lowest is never below the fair
    minimum, so the referee's floor and the worker's floor agree.
    """
    if hours <= 0:
        raise ValueError("hours must be positive")
    ask = math.ceil(ask_per_hour * hours)
    lowest = math.ceil(max(lowest_per_hour * hours, fair_min_value))
    return ask, lowest


def explain(
    hours: float,
    skill: str,
    hardship: Iterable[str] = (),
    travel_km: float = 0,
    own_equipment: bool = False,
) -> dict:
    """Return a short breakdown of how ``fair_min`` was reached.

    Meant for showing customers why a price was blocked or what the fair
    floor is. ``total`` always equals ``fair_min`` with the same inputs.
    """
    tags = sorted(set(hardship))
    uplift = hardship_uplift(tags)
    paid = hours_paid(hours)
    factor = skill_factor(skill)
    extras = allowances(travel_km, own_equipment)
    core = BASE_RATE * paid * factor * (1 + uplift)
    rounded = round_up_to_10(core)
    return {
        "base_rate": BASE_RATE,
        "hours_requested": float(hours),
        "hours_paid": paid,
        "skill": skill,
        "skill_factor": factor,
        "hardship": tags,
        "hardship_pct": round(uplift * 100),
        "subtotal": round(core, 2),
        "rounded": rounded,
        "allowances": extras,
        "total": rounded + sum(extras.values()),
    }
