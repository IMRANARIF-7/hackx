"""Tests for backend.db and backend.seed."""

import pytest

from backend.db import Database
from backend.seed import demo_dates, reset


@pytest.fixture()
def db() -> Database:
    database = Database(":memory:")
    reset(database)
    yield database
    database.close()


# --- counts ----------------------------------------------------------------


def test_counts(db: Database) -> None:
    assert db.count("workers") == 4       # Aslam, Bilal, Kamran, Javed
    assert db.count("customers") == 4     # A, B, C, D
    assert db.count("jobs") == 4          # job_A .. job_D
    assert db.count("schedule") == 2      # Aslam's two confirmed slots
    assert db.count("deals") == 0
    assert db.count("agent_log") == 0
    assert db.count("notifications") == 0
    assert db.count("runs") == 0


def test_reset_is_idempotent(db: Database) -> None:
    reset(db)
    reset(db)
    assert db.count("workers") == 4
    assert db.count("jobs") == 4
    assert db.count("schedule") == 2


# --- scenario 1 ------------------------------------------------------------


def test_aslam_confirmed_total_is_1100(db: Database) -> None:
    today, _ = demo_dates()
    assert db.worker_confirmed_total("aslam", today) == 1100
    assert db.worker_confirmed_total("aslam") == 1100
    slots = db.worker_schedule("aslam", today)
    assert [s["price"] for s in slots] == [450, 650]
    assert [s["area"] for s in slots] == ["DHA Phase 5", "Model Town"]


def test_aslam_profile(db: Database) -> None:
    today, _ = demo_dates()
    aslam = db.get_worker("aslam")
    assert aslam is not None
    assert aslam["skill_level"] == "helper"
    assert aslam["learning"] == "painting"
    assert aslam["daily_target"] == 1800
    assert aslam["ask_per_hour"] == 280
    assert aslam["lowest_per_hour"] == 245
    assert aslam["rating"] == 4.8
    assert aslam["jobs_done"] == 46
    assert aslam["radius_km"] == 10
    assert aslam["free_slots"] == [{"date": today, "start": "14:00", "end": "18:00"}]
    assert isinstance(aslam["skills"], list)  # JSON decoded


def test_scenario_1_jobs(db: Database) -> None:
    today, _ = demo_dates()
    jobs = {j["id"]: j for j in db.list_jobs(date=today)}
    assert set(jobs) == {"job_A", "job_B", "job_C"}
    assert (jobs["job_A"]["offer"], jobs["job_A"]["max_fee"], jobs["job_A"]["hours"]) == (400, 450, 2.5)
    assert (jobs["job_B"]["offer"], jobs["job_B"]["max_fee"], jobs["job_B"]["hours"]) == (650, 700, 2.5)
    assert (jobs["job_C"]["offer"], jobs["job_C"]["max_fee"], jobs["job_C"]["hours"]) == (700, 750, 3)
    assert jobs["job_C"]["hardship"] == ["heavy"]
    assert jobs["job_B"]["area"] == "Model Town"
    assert all(j["start_time"] == "14:00" for j in jobs.values())


# --- scenario 2 ------------------------------------------------------------


def test_scenario_2_job(db: Database) -> None:
    _, tomorrow = demo_dates()
    job = db.get_job("job_D")
    assert job is not None
    assert job["customer_id"] == "D"
    assert job["skill_level"] == "skilled"
    assert (job["offer"], job["max_fee"], job["hours"]) == (600, 700, 1)
    assert job["min_rating"] == 4.5
    assert (job["date"], job["start_time"]) == (tomorrow, "10:00")


def test_scenario_2_workers(db: Database) -> None:
    skilled = {w["id"] for w in db.list_workers(skill_level="skilled")}
    assert skilled == {"bilal", "kamran"}
    javed = db.get_worker("javed")
    assert javed["skill_level"] == "unskilled"
    bilal = db.get_worker("bilal")
    kamran = db.get_worker("kamran")
    assert (bilal["ask_per_hour"], bilal["lowest_per_hour"], bilal["rating"]) == (400, 320, 4.9)
    assert (kamran["ask_per_hour"], kamran["lowest_per_hour"], kamran["rating"]) == (450, 350, 4.6)


def test_every_location_has_coordinates(db: Database) -> None:
    for w in db.list_workers():
        assert w["lat"] and w["lon"], w["id"]
    for c in db.list_customers():
        assert c["lat"] and c["lon"], c["id"]
    for j in db.list_jobs():
        assert j["lat"] and j["lon"], j["id"]


# --- db helpers ------------------------------------------------------------


def test_deal_roundtrip(db: Database) -> None:
    run_id = db.insert_run("worker_initiated", initiator="aslam")
    deal_id = db.insert_deal({
        "run_id": run_id, "job_id": "job_B", "worker_id": "aslam", "customer_id": "B",
        "price": 650, "hours": 2.5, "fair_min": 610,
    })
    deal = db.get_deal(deal_id)
    assert deal["status"] == "pending"
    assert deal["worker_answer"] is None
    db.update_deal(deal_id, worker_answer="yes", status="booked")
    deal = db.get_deal(deal_id)
    assert (deal["status"], deal["worker_answer"]) == ("booked", "yes")
    assert db.list_deals(run_id=run_id)[0]["id"] == deal_id
    db.finish_run(run_id, summary={"booked": deal_id})
    run = db.get_run(run_id)
    assert run["status"] == "done"
    assert run["summary"] == {"booked": deal_id}


def test_log_filtered_by_viewer(db: Database) -> None:
    run_id = db.insert_run("worker_initiated", initiator="aslam")
    db.log_message({"run_id": run_id, "round": 1, "from": "worker:aslam", "to": "customer:B",
                    "type": "work_request", "job_id": "job_B", "hours": 2.5, "price": 700,
                    "text": "Free from 14:00, can help with painting."})
    db.log_message({"run_id": run_id, "round": 1, "from": "worker:aslam", "to": "customer:C",
                    "type": "work_request", "job_id": "job_C", "hours": 3, "price": 840,
                    "text": "Free from 14:00, can shift bricks."})
    db.log_message({"run_id": run_id, "round": 1, "from": "referee", "to": "customer:A",
                    "type": "blocked", "job_id": "job_A", "price": 450, "fair_min": 610,
                    "status": "blocked", "text": "Offer below fair minimum."})

    assert len(db.get_log(run_id)) == 3
    for_b = db.get_log(run_id, viewer="customer:B")
    assert len(for_b) == 1 and for_b[0]["job_id"] == "job_B"
    for_a = db.get_log(run_id, viewer="customer:A")
    assert len(for_a) == 1 and for_a[0]["status"] == "blocked"
    assert len(db.get_log(run_id, viewer="worker:aslam")) == 2
    assert db.get_log(run_id, viewer="customer:D") == []
    assert for_b[0]["from"] == "worker:aslam" and for_b[0]["to"] == "customer:B"


def test_log_rejects_unknown_type(db: Database) -> None:
    run_id = db.insert_run("customer_initiated", initiator="job_D")
    with pytest.raises(ValueError):
        db.log_message({"run_id": run_id, "from": "platform", "to": "all", "type": "gossip"})


def test_notification_expiry(db: Database) -> None:
    nid = db.insert_notification({
        "user_id": "worker:aslam", "title": "Deal", "body": "Customer B offers 650",
        "deal_id": None, "expires_at": "2000-01-01T00:00:00+00:00",
    })
    assert db.get_notification(nid)["status"] == "unread"
    assert db.expire_notifications() == 1
    assert db.get_notification(nid)["status"] == "expired"
    assert db.list_notifications(user_id="worker:aslam", status="expired")[0]["id"] == nid
