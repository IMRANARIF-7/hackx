"""API tests with FastAPI's TestClient and fake agent calls (no API key needed)."""

import io
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.main import create_app
from backend.seed import demo_dates


def no_llm(*args, **kwargs):
    return None


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    app = create_app(db_path=str(tmp_path / "api.db"), agent=no_llm, use_llm=False,
                     expiry_interval=None, offline=False)
    # keep cached runs out of the repo during tests
    import agents.engine as engine
    engine.CACHE_DIR = tmp_path / "cached_runs"
    with TestClient(app) as c:
        c.post("/demo/reset")
        yield c


def wait_done(client: TestClient, run_id: str, timeout: float = 20.0) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        status = client.get("/agents/status", params={"run_id": run_id}).json()
        if status["status"] in ("done", "failed"):
            return status
        time.sleep(0.05)
    raise AssertionError(f"run {run_id} did not finish")


# --- basics -------------------------------------------------------------------------


def test_health_and_reset(client: TestClient) -> None:
    health = client.get("/health").json()
    assert health["status"] == "ok" and health["llm"] is False and health["offline_demo"] is False
    counts = client.post("/demo/reset").json()
    assert counts == {"workers": 4, "customers": 4, "jobs": 4, "schedule": 2}


def test_availability_update(client: TestClient) -> None:
    today, _ = demo_dates()
    r = client.post("/workers/aslam/availability", json={
        "free_slots": [{"date": today, "start": "15:00", "end": "19:00"}], "ask_per_hour": 300, "radius_km": 12})
    assert r.status_code == 200
    w = r.json()
    assert w["ask_per_hour"] == 300 and w["radius_km"] == 12 and w["lowest_per_hour"] == 245
    assert w["free_slots"] == [{"date": today, "start": "15:00", "end": "19:00"}]
    assert client.post("/workers/nobody/availability", json={}).status_code == 404
    assert client.post("/workers/aslam/availability", json={"ask_per_hour": -5}).status_code == 422


def test_post_job_runs_safety_check(client: TestClient) -> None:
    _, tomorrow = demo_dates()
    base = {"customer_id": "B", "job_type": "cleaning", "date": tomorrow, "start_time": "09:00", "offer": 500,
            "max_fee": 600, "skill_level": "unskilled", "hours": 2, "hardship": ["dirty"]}
    ok = client.post("/jobs", json={**base, "description": "Clean the courtyard and wash the floor"})
    assert ok.status_code == 201
    job = ok.json()
    assert job["status"] == "open" and job["safety"]["flag"] is False
    assert job["end_time"] == "11:00" and job["area"] == "Model Town" and job["fair_min"] == 470
    held = client.post("/jobs", json={**base, "description": "Come alone at night, bring your CNIC"})
    assert held.status_code == 201 and held.json()["status"] == "held" and held.json()["safety"]["flag"] is True
    assert client.post("/agents/run-job/" + held.json()["id"]).status_code == 409
    assert client.post("/jobs", json={**base, "description": "x" * 10, "max_fee": 100}).status_code == 422
    assert client.post("/jobs", json={**base, "description": "ok job", "customer_id": "Z"}).status_code == 404


def test_job_from_photo_returns_unsaved_draft(client: TestClient) -> None:
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    r = client.post("/jobs/from-photo", files={"image": ("tap.png", io.BytesIO(png), "image/png")},
                    data={"note": "nal tapak raha hai"})
    assert r.status_code == 200
    draft = r.json()
    assert draft["needs_review"] is True and draft["source"] == "fallback"
    assert draft["fair_min"] == 490 and draft["explain"]["total"] == 490
    assert client.post("/demo/reset").json()["jobs"] == 4   # nothing was saved


def test_hunar(client: TestClient) -> None:
    h = client.get("/workers/aslam/hunar").json()
    assert h == {"worker_id": "aslam", "name": "Aslam", "level": "helper",
                 "skills": ["helper", "loading", "painting_helper", "garden"], "learning": "painting",
                 "jobs_done": 46, "rating": 4.8, "verified": True, "tools": []}
    assert client.get("/workers/zzz/hunar").status_code == 404


def test_log_requires_viewer(client: TestClient) -> None:
    run = client.post("/agents/run-night", params={"worker_id": "aslam"}).json()
    wait_done(client, run["run_id"])
    assert client.get("/agents/log", params={"run_id": run["run_id"]}).status_code == 422
    assert client.get("/agents/log", params={"run_id": run["run_id"], "viewer": "spy"}).status_code == 422
    assert client.get("/agents/status", params={"run_id": "run_nope"}).status_code == 404


# --- the full scenario 1 flow --------------------------------------------------------


def test_scenario_1_full_flow(client: TestClient) -> None:
    today, _ = demo_dates()
    plan_before = client.get("/workers/aslam/plan").json()
    assert plan_before["confirmed_total"] == 1100 and plan_before["gap"] == 700

    started = client.post("/agents/run-night", params={"worker_id": "aslam"})
    assert started.status_code == 202
    run_id = started.json()["run_id"]
    assert started.json()["status"] == "running"

    status = wait_done(client, run_id)
    assert status["status"] == "done" and status["mode"] == "worker_initiated"
    deals = {d["status"]: d for d in status["deals"]}
    assert deals["pending"]["job_id"] == "job_B" and deals["standby"]["job_id"] == "job_C"
    deal_id = deals["pending"]["id"]
    price = deals["pending"]["price"]

    # Customer B sees only their own thread.
    log_b = client.get("/agents/log", params={"run_id": run_id, "viewer": "customer:B"}).json()
    assert log_b["run_status"] == "done" and log_b["messages"]
    assert all(m["from"] == "customer:B" or m["to"] == "customer:B" for m in log_b["messages"])
    assert all(m["job_id"] in (None, "job_B") for m in log_b["messages"])
    assert any(m["type"] == "ask_human" for m in log_b["messages"])
    # Incremental polling with `after`.
    first_id = log_b["messages"][0]["id"]
    rest = client.get("/agents/log", params={"run_id": run_id, "viewer": "customer:B", "after": first_id}).json()
    assert len(rest["messages"]) == len(log_b["messages"]) - 1
    assert rest["last_id"] == log_b["last_id"]
    tail = client.get("/agents/log", params={"run_id": run_id, "viewer": "customer:B", "after": log_b["last_id"]}).json()
    assert tail["messages"] == [] and tail["last_id"] == log_b["last_id"]
    # Customer A sees the referee block, nothing about B.
    log_a = client.get("/agents/log", params={"run_id": run_id, "viewer": "customer:A"}).json()
    assert any(m["type"] == "blocked" for m in log_a["messages"])
    assert not any(m["job_id"] == "job_B" for m in log_a["messages"])

    # Both humans were notified.
    notes_w = client.get("/notifications", params={"user": "worker:aslam", "status": "unread"}).json()
    notes_c = client.get("/notifications", params={"user": "customer:B", "status": "unread"}).json()
    assert len(notes_w) == 1 and notes_w[0]["deal_id"] == deal_id and notes_w[0]["body"].endswith("Accept?")
    assert len(notes_c) == 1 and notes_c[0]["body"].startswith("Worker found: Aslam, rated 4.8")

    # Wrong party is refused; the worker says yes; the customer says yes.
    assert client.post(f"/deals/{deal_id}/confirm", json={"user": "customer:C", "answer": "yes"}).status_code == 409
    r1 = client.post(f"/deals/{deal_id}/confirm", json={"user": "worker:aslam", "answer": "yes"}).json()
    assert r1["booked"] is False and r1["waiting_for"] == "customer" and r1["deal"]["worker_answer"] == "yes"
    r2 = client.post(f"/deals/{deal_id}/confirm", json={"user": "customer:B", "answer": "yes"}).json()
    assert r2["booked"] is True and r2["deal"]["status"] == "booked"
    assert r2["address"] == "House 45, Block C, Model Town"          # rule 8: shared only now
    assert deals["standby"]["id"] in r2["cancelled"]                   # rule 6: slot locked, others cancelled

    # Confirming again is refused; the plan grew; the slot is confirmed.
    assert client.post(f"/deals/{deal_id}/confirm", json={"user": "customer:B", "answer": "yes"}).status_code == 409
    plan = client.get("/workers/aslam/plan").json()
    assert plan["confirmed_total"] == 1100 + price
    assert plan["gap"] == max(1800 - (1100 + price), 0)
    assert [j["start_time"] for j in plan["jobs"]] == ["09:00", "12:00", "14:00"]
    assert plan["jobs"][-1]["status"] == "confirmed" and plan["jobs"][-1]["deal_id"] == deal_id
    assert plan["pending_deals"] == []
    status_after = client.get("/agents/status", params={"run_id": run_id}).json()
    assert {d["status"] for d in status_after["deals"]} == {"booked", "cancelled"}
    assert client.get("/notifications", params={"user": "worker:aslam", "status": "unread"}).json() == []


def test_decline_offers_standby(client: TestClient) -> None:
    run_id = client.post("/agents/run-night", params={"worker_id": "aslam"}).json()["run_id"]
    status = wait_done(client, run_id)
    deals = {d["status"]: d for d in status["deals"]}
    r = client.post(f"/deals/{deals['pending']['id']}/confirm", json={"user": "customer:B", "answer": "no"}).json()
    assert r["booked"] is False and r["deal"]["status"] == "cancelled"
    assert r["standby_offered"]["id"] == deals["standby"]["id"] and r["standby_offered"]["status"] == "pending"
    notes = client.get("/notifications", params={"user": "customer:C", "status": "unread"}).json()
    assert len(notes) == 1 and notes[0]["deal_id"] == deals["standby"]["id"]
    assert notes[0]["title"].startswith("Standby")
    plan = client.get("/workers/aslam/plan").json()
    assert plan["confirmed_total"] == 1100 and len(plan["pending_deals"]) == 1


def test_scenario_2_via_api(client: TestClient) -> None:
    run_id = client.post("/agents/run-job/job_D").json()["run_id"]
    status = wait_done(client, run_id)
    deals = {d["status"]: d for d in status["deals"]}
    assert deals["pending"]["worker_id"] == "bilal" and deals["standby"]["worker_id"] == "kamran"
    log_d = client.get("/agents/log", params={"run_id": run_id, "viewer": "customer:D"}).json()
    assert any(m["type"] == "job_request" for m in log_d["messages"])
    log_bilal = client.get("/agents/log", params={"run_id": run_id, "viewer": "worker:bilal"}).json()
    assert not any("kamran" in (m["from"] + m["to"]) for m in log_bilal["messages"])
    assert client.get("/agents/log", params={"run_id": run_id, "viewer": "worker:javed"}).json()["messages"] == []
