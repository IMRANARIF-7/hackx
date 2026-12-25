"""Matching: who gets to negotiate (rule 1: only the top 5 matches).

Two directions:

- ``match_jobs_for_worker``: open jobs that fit a worker's free slot, skill,
  radius, won't-do list and the customer's preferences.
- ``match_workers_for_job``: workers whose skill, rating, free time, radius
  and schedule fit a posted job.

Also holds the geometry shared with the referee.
"""

from __future__ import annotations

from math import asin, cos, radians, sin, sqrt
from typing import Any, Mapping

from backend.db import Database

Row = Mapping[str, Any]

EARTH_RADIUS_KM = 6371.0
TOP_N = 5
SKILL_ORDER: dict[str, int] = {"unskilled": 0, "helper": 1, "skilled": 2}


# --- geometry -----------------------------------------------------------------


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two points in kilometres."""
    la1, lo1, la2, lo2 = map(radians, (lat1, lon1, lat2, lon2))
    h = sin((la2 - la1) / 2) ** 2 + cos(la1) * cos(la2) * sin((lo2 - lo1) / 2) ** 2
    return 2 * EARTH_RADIUS_KM * asin(sqrt(h))


def distance_km(a: Row, b: Row) -> float:
    """Distance between two rows that carry ``lat`` and ``lon`` (0 if missing)."""
    if a.get("lat") is None or b.get("lat") is None:
        return 0.0
    return haversine_km(a["lat"], a["lon"], b["lat"], b["lon"])


# --- small predicates -----------------------------------------------------------


def skill_ok(worker_level: str, job_level: str) -> bool:
    """A worker may take a job at or below their own skill level."""
    return SKILL_ORDER.get(worker_level, 0) >= SKILL_ORDER.get(job_level, 0)


def trade_ok(worker: Row, job: Row) -> bool:
    """A skilled job needs a worker in that trade, so a plumber is never sent to do wiring."""
    if job.get("skill_level") != "skilled" or job.get("job_type") in (None, "", "other"):
        return True
    return job["job_type"] in (worker.get("skills") or [])


def end_time_of(job: Row) -> str:
    """Job end as HH:MM, derived from hours when ``end_time`` is missing."""
    if job.get("end_time"):
        return job["end_time"]
    h, m = map(int, job["start_time"].split(":"))
    total = h * 60 + m + round(float(job["hours"]) * 60)
    return f"{total // 60:02d}:{total % 60:02d}"


def slot_covers(slot: Row, date: str, start: str, end: str) -> bool:
    """True when a free slot {date,start,end} fully contains the given time."""
    return slot.get("date") == date and slot.get("start", "99:99") <= start and slot.get("end", "00:00") >= end


def free_slot_for(worker: Row, date: str, start: str, end: str) -> dict[str, Any] | None:
    """The worker's free slot that covers this time, if any."""
    for slot in worker.get("free_slots") or []:
        if slot_covers(slot, date, start, end):
            return slot
    return None


def schedule_clashes(db: Database, worker_id: str, date: str, start: str, end: str) -> bool:
    """True when a confirmed or locked slot overlaps the time."""
    for s in db.worker_schedule(worker_id, date):
        if s["status"] in ("confirmed", "locked") and start < s["end_time"] and end > s["start_time"]:
            return True
    return False


def teaches_trade(worker: Row, job: Row) -> bool:
    """True when the job is in the trade the worker is learning."""
    learning = (worker.get("learning") or "").lower()
    if not learning:
        return False
    haystack = f"{job.get('job_type', '')} {job.get('description', '')}".lower()
    return learning in haystack


def preferences_ok(job: Row, worker: Row) -> bool:
    """Customer preferences: minimum rating and female worker."""
    if float(job.get("min_rating") or 0) > float(worker.get("rating") or 0):
        return False
    if job.get("female_worker") and (worker.get("gender") or "male") != "female":
        return False
    return True


# --- matching -------------------------------------------------------------------


def match_jobs_for_worker(
    db: Database,
    worker: Row,
    slot: Row | None = None,
    limit: int = TOP_N,
) -> list[dict[str, Any]]:
    """Top matching open jobs for a worker's free slot.

    Each match is ``{"job", "customer", "distance_km", "teaches_trade", "score"}``.
    """
    slots = [slot] if slot else list(worker.get("free_slots") or [])
    if not slots:
        return []
    matches: list[dict[str, Any]] = []
    wont_do = set(worker.get("wont_do") or [])
    for free in slots:
        for job in db.list_jobs(status="open", date=free.get("date")):
            end = end_time_of(job)
            if not slot_covers(free, job["date"], job["start_time"], end):
                continue
            if not skill_ok(worker["skill_level"], job["skill_level"]):
                continue
            if not trade_ok(worker, job) or job.get("job_type") in wont_do:
                continue
            if not preferences_ok(job, worker):
                continue
            customer = db.get_customer(job["customer_id"])
            if customer is None or not customer.get("agent_contact_ok", 1):
                continue
            dist = distance_km(worker, job)
            if dist > float(worker.get("radius_km") or 0):
                continue
            if schedule_clashes(db, worker["id"], job["date"], job["start_time"], end):
                continue
            teaches = teaches_trade(worker, job)
            per_hour = float(job["offer"]) / max(float(job["hours"]), 1)
            score = per_hour - 15 * dist + (60 if teaches else 0)
            matches.append({"job": job, "customer": customer, "distance_km": round(dist, 1),
                            "teaches_trade": teaches, "score": round(score, 1)})
    matches.sort(key=lambda m: m["score"], reverse=True)
    return matches[:limit]


def match_workers_for_job(db: Database, job: Row, limit: int = TOP_N) -> list[dict[str, Any]]:
    """Top matching workers for a posted job.

    Each match is ``{"worker", "distance_km", "score"}``.
    """
    end = end_time_of(job)
    matches: list[dict[str, Any]] = []
    for worker in db.list_workers():
        if not worker.get("agent_contact_ok", 1):
            continue
        if not skill_ok(worker["skill_level"], job["skill_level"]):
            continue
        if not trade_ok(worker, job) or job.get("job_type") in set(worker.get("wont_do") or []):
            continue
        if not preferences_ok(job, worker):
            continue
        if free_slot_for(worker, job["date"], job["start_time"], end) is None:
            continue
        dist = distance_km(worker, job)
        if dist > float(worker.get("radius_km") or 0):
            continue
        if schedule_clashes(db, worker["id"], job["date"], job["start_time"], end):
            continue
        score = 100 * float(worker.get("rating") or 0) - 10 * dist + (20 if worker.get("verified") else 0)
        matches.append({"worker": worker, "distance_km": round(dist, 1), "score": round(score, 1)})
    matches.sort(key=lambda m: m["score"], reverse=True)
    return matches[:limit]
