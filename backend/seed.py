"""Demo data for Poori Dihari.

Loads the two scenarios from docs/rules.md exactly as written, with approximate
real coordinates for the Lahore areas named. ``reset()`` clears every table
and reloads everything, so the demo always starts from the same state.

Dates: scenario 1 happens "today" and scenario 2 "tomorrow". Both default to
the real calendar and can be pinned with ``POORI_DEMO_DATE=YYYY-MM-DD``.
"""

from __future__ import annotations

import os
from datetime import date, timedelta

from backend.db import Database, get_db

# Approximate centre points of Lahore areas (lat, lon).
AREAS: dict[str, tuple[float, float]] = {
    "Township": (31.4560, 74.3080),
    "Johar Town": (31.4697, 74.2728),
    "Model Town": (31.4818, 74.3208),
    "Iqbal Town": (31.4930, 74.2990),      # southern edge, near Wahdat Road
    "DHA Phase 4": (31.4700, 74.4105),
    "DHA Phase 5": (31.4616, 74.4089),
    "DHA Phase 6": (31.4725, 74.4423),
    "Gulberg": (31.5100, 74.3550),         # Gulberg III
    "Shahdara": (31.6281, 74.2874),
}


def demo_dates() -> tuple[str, str]:
    """Return (today, tomorrow) as ISO dates, honouring POORI_DEMO_DATE."""
    pinned = os.environ.get("POORI_DEMO_DATE")
    today = date.fromisoformat(pinned) if pinned else date.today()
    return today.isoformat(), (today + timedelta(days=1)).isoformat()


def _coords(area: str) -> dict[str, float]:
    lat, lon = AREAS[area]
    return {"lat": lat, "lon": lon}


def _end_time(start: str, hours: float) -> str:
    """Add ``hours`` to an HH:MM string."""
    h, m = map(int, start.split(":"))
    total = h * 60 + m + round(hours * 60)
    return f"{total // 60:02d}:{total % 60:02d}"


# --------------------------------------------------------------------------
# Scenario 1: worker-initiated (gap fill)
# --------------------------------------------------------------------------


def seed_scenario_1(db: Database, today: str) -> None:
    """Aslam has a free afternoon; customers A, B and C have afternoon jobs."""
    db.insert_worker({
        "id": "aslam",
        "name": "Aslam",
        "skill_level": "helper",
        "skills": ["helper", "loading", "painting_helper", "garden"],
        "learning": "painting",
        "area": "Township",
        **_coords("Township"),
        "radius_km": 10,
        "transport": "bus",
        "ask_per_hour": 280,
        "lowest_per_hour": 245,
        "tools": [],
        "daily_target": 1800,
        "wont_do": ["sewer_cleaning"],
        "free_slots": [{"date": today, "start": "14:00", "end": "18:00"}],
        "rating": 4.8,
        "jobs_done": 46,
        "verified": 1,
    })
    # Confirmed work so far today: 450 + 650 = 1100
    db.insert_schedule({
        "worker_id": "aslam", "date": today, "start_time": "09:00", "end_time": "11:00",
        "title": "Garden work", "area": "DHA Phase 5", "price": 450, "status": "confirmed",
    })
    db.insert_schedule({
        "worker_id": "aslam", "date": today, "start_time": "12:00", "end_time": "14:00",
        "title": "Furniture shifting", "area": "Model Town", "price": 650, "status": "confirmed",
    })

    customers = [
        ("A", "Customer A", "Johar Town", "House 12, Block G, Johar Town", 4.2),
        ("B", "Customer B", "Model Town", "House 45, Block C, Model Town", 4.7),
        ("C", "Customer C", "Iqbal Town", "Plot 8, Karim Block, Iqbal Town", 4.4),
    ]
    for cid, name, area, address, rating in customers:
        db.insert_customer({
            "id": cid, "name": name, "area": area, **_coords(area),
            "address": address, "rating": rating, "agent_contact_ok": 1,
            "saved_flexible_jobs": [],
        })

    db.insert_job({
        "id": "job_A", "customer_id": "A",
        "description": "Painter's helper needed for an afternoon",
        "job_type": "painting_helper",
        "date": today, "start_time": "14:00", "end_time": _end_time("14:00", 2.5),
        "offer": 400, "max_fee": 450, "skill_level": "helper", "hours": 2.5,
        "num_workers": 1, "hardship": [], "tools_provided": 1, "urgency": "normal",
        "area": "Johar Town", **_coords("Johar Town"),
    })
    db.insert_job({
        "id": "job_B", "customer_id": "B",
        "description": "Helper for Ustad Rafiq's painting job",
        "job_type": "painting_helper",
        "date": today, "start_time": "14:00", "end_time": _end_time("14:00", 2.5),
        "offer": 650, "max_fee": 700, "skill_level": "helper", "hours": 2.5,
        "num_workers": 1, "hardship": [], "tools_provided": 1, "urgency": "normal",
        "area": "Model Town", **_coords("Model Town"),
    })
    db.insert_job({
        "id": "job_C", "customer_id": "C",
        "description": "Brick shifting at a construction site",
        "job_type": "loading",
        "date": today, "start_time": "14:00", "end_time": _end_time("14:00", 3),
        "offer": 700, "max_fee": 750, "skill_level": "unskilled", "hours": 3,
        "num_workers": 1, "hardship": ["heavy"], "tools_provided": 1, "urgency": "normal",
        "area": "Iqbal Town", **_coords("Iqbal Town"),
    })


# --------------------------------------------------------------------------
# Scenario 2: customer-initiated (job post)
# --------------------------------------------------------------------------


def seed_scenario_2(db: Database, tomorrow: str) -> None:
    """Customer D posts a plumbing job; Bilal, Kamran and Javed are available."""
    db.insert_customer({
        "id": "D", "name": "Customer D", "area": "DHA Phase 6", **_coords("DHA Phase 6"),
        "address": "House 101, Street 7, DHA Phase 6", "rating": 4.9,
        "agent_contact_ok": 1, "saved_flexible_jobs": [],
    })
    db.insert_job({
        "id": "job_D", "customer_id": "D",
        "description": "Kitchen tap leak, needs a skilled plumber",
        "job_type": "plumbing",
        "date": tomorrow, "start_time": "10:00", "end_time": "11:00",
        "offer": 600, "max_fee": 700, "skill_level": "skilled", "hours": 1,
        "num_workers": 1, "hardship": [], "tools_provided": 1, "urgency": "normal",
        "min_rating": 4.5,
        "area": "DHA Phase 6", **_coords("DHA Phase 6"),
    })

    db.insert_worker({
        "id": "bilal", "name": "Bilal", "skill_level": "skilled",
        "skills": ["plumbing"], "learning": None,
        "area": "DHA Phase 4", **_coords("DHA Phase 4"),   # about 3 km from job D
        "radius_km": 8, "transport": "motorbike",
        "ask_per_hour": 400, "lowest_per_hour": 320,
        "tools": ["plumbing_kit"], "daily_target": 2500, "wont_do": [],
        "free_slots": [{"date": tomorrow, "start": "09:00", "end": "13:00"}],
        "rating": 4.9, "jobs_done": 120, "verified": 1,
    })
    db.insert_worker({
        "id": "kamran", "name": "Kamran", "skill_level": "skilled",
        "skills": ["plumbing"], "learning": None,
        "area": "Gulberg", **_coords("Gulberg"),            # about 9 km from job D
        "radius_km": 12, "transport": "motorbike",
        "ask_per_hour": 450, "lowest_per_hour": 350,
        "tools": ["plumbing_kit"], "daily_target": 2800, "wont_do": [],
        "free_slots": [{"date": tomorrow, "start": "10:00", "end": "12:00"}],
        "rating": 4.6, "jobs_done": 85, "verified": 1,
    })
    db.insert_worker({
        "id": "javed", "name": "Javed", "skill_level": "unskilled",
        "skills": ["loading", "cleaning"], "learning": None,
        "area": "Shahdara", **_coords("Shahdara"),
        "radius_km": 15, "transport": "bus",
        "ask_per_hour": 220, "lowest_per_hour": 200,
        "tools": [], "daily_target": 1500, "wont_do": [],
        "free_slots": [{"date": tomorrow, "start": "08:00", "end": "20:00"}],
        "rating": 4.3, "jobs_done": 30, "verified": 0,
    })


# --------------------------------------------------------------------------


def seed(db: Database) -> None:
    """Load both demo scenarios into an empty database."""
    today, tomorrow = demo_dates()
    seed_scenario_1(db, today)
    seed_scenario_2(db, tomorrow)


def reset(db: Database | None = None, path: str | None = None) -> Database:
    """Clear every table and reload the demo data. Returns the database."""
    db = db or get_db(path)
    db.init_schema()
    db.clear()
    seed(db)
    return db


if __name__ == "__main__":
    database = reset()
    print(f"Seeded {database.path}: "
          f"{database.count('workers')} workers, {database.count('customers')} customers, "
          f"{database.count('jobs')} jobs, {database.count('schedule')} schedule slots")
