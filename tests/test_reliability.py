"""Build 12: expiry, standby fallback, cancel + auto replan, offline replay."""

import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import agents.engine as engine
from agents.engine import replay_cached_run, run_negotiation, save_cached_run
from backend import deals as deals_mod
from backend.db import Database
from backend.main import create_app
from backend.notifications import expire_and_offer_standby
from backend.seed import demo_dates, reset


def no_llm(*args, **kwargs):
    return None


@pytest.fixture()
def db() -> Database:
    database = Database(":memory:")
    reset(database)
    yield database
    database.close()


def wait_done(client: TestClient, run_id: str, timeout: float = 20.0) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        status = client.get("/agents/status", params={"run_id": run_id}).json()
        if status["status"] in ("done", "failed"):
            return status
        time.sleep(0.05)
    raise AssertionError(f"run {run_id} did not finish")


# --- 1. expiry -> standby ------------------------------------------------------------


def test_expired_notifications_offer_the_standby(db: Database) -> None:
    run_id = run_negotiation("worker", "aslam", db=db, agent=no_llm, use_llm=False)
    deals = {d["status"]: d for d in db.list_deals(run_id=run_id)}
    pending, standby = deals["pending"], deals["standby"]

    assert expire_and_offer_standby(db) == []                 # nothing is overdue yet
    for n in db.list_notifications(status="unread"):
        db.update_notification(n["id"], expires_at="2000-01-01T00:00:00+00:00")

    offered = expire_and_offer_standby(db)
    assert [d["id"] for d in offered] == [standby["id"]]
    assert db.get_deal(pending["id"])["status"] == "expired"
    assert db.get_deal(standby["id"])["status"] == "pending"
    fresh = db.list_notifications(status="unread")
    assert {n["user_id"] for n in fresh} == {"worker:aslam", "customer:C"}
    assert all(n["deal_id"] == standby["id"] and n["title"].startswith("Standby") for n in fresh)
    log = db.get_log(run_id)
    assert any("expired" in m["text"] for m in log if m["type"] == "system")
    assert sum(1 for m in log if m["type"] == "ask_human" and m["deal_id"] == standby["id"]) == 2
    assert expire_and_offer_standby(db) == []                 # idempotent


def test_expiry_with_no_standby_just_expires(db: Database) -> None:
    run_id = run_negotiation("job", "job_D", db=db, agent=no_llm, use_llm=False)
    deals = {d["status"]: d for d in db.list_deals(run_id=run_id)}
    db.update_deal(deals["standby"]["id"], status="cancelled")
    for n in db.list_notifications(status="unread"):
        db.update_notification(n["id"], expires_at="2000-01-01T00:00:00+00:00")
    assert expire_and_offer_standby(db) == []
    assert db.get_deal(deals["pending"]["id"])["status"] == "expired"
    assert any("no standby" in m["text"] for m in db.get_log(run_id))


# --- 2. cancel + auto replan -------------------------------------------------------------


def test_cancel_frees_slot_and_replans_when_short(db: Database) -> None:
    today, _ = demo_dates()
    run_id = run_negotiation("worker", "aslam", db=db, agent=no_llm, use_llm=False)
    deal = db.list_deals(run_id=run_id, status="pending")[0]
    deals_mod.confirm(db, deal["id"], "worker:aslam", "yes")
    booked = deals_mod.confirm(db, deal["id"], "customer:B", "yes")
    assert booked["booked"] and db.worker_confirmed_total("aslam", today) == 1100 + deal["price"]

    replans: list[str] = []
    result = deals_mod.cancel(db, deal["id"], "customer:B", "Ustad Rafiq postponed",
                              replan=lambda wid: replans.append(wid) or "run_new")
    assert result["deal"]["status"] == "cancelled"
    assert result["replan_run_id"] == "run_new" and replans == ["aslam"]
    assert result["short_by"] == 700
    assert db.worker_confirmed_total("aslam", today) == 1100          # slot freed
    assert not any(s.get("deal_id") == deal["id"] for s in db.worker_schedule("aslam", today))
    assert db.get_job("job_B")["status"] == "cancelled"                  # customer pulled the job
    assert any("cancelled by the customer" in m["text"] for m in db.get_log(run_id))


def test_cancel_does_not_replan_when_target_met(db: Database) -> None:
    db.update_worker("aslam", daily_target=1000)
    run_id = run_negotiation("worker", "aslam", db=db, agent=no_llm, use_llm=False)
    deal = db.list_deals(run_id=run_id, status="pending")[0]
    deals_mod.confirm(db, deal["id"], "worker:aslam", "yes")
    deals_mod.confirm(db, deal["id"], "customer:B", "yes")
    result = deals_mod.cancel(db, deal["id"], "worker:aslam", "sick", replan=lambda wid: "should-not-run")
    assert result["replan_run_id"] is None and result["short_by"] == 0
    assert db.get_job("job_B")["status"] == "open"                       # worker cancelled: job reopens


def test_cancel_rejects_wrong_user_or_state(db: Database) -> None:
    run_id = run_negotiation("worker", "aslam", db=db, agent=no_llm, use_llm=False)
    deal = db.list_deals(run_id=run_id, status="pending")[0]
    with pytest.raises(deals_mod.DealError):
        deals_mod.cancel(db, deal["id"], "customer:D", "not mine")
    deals_mod.cancel(db, deal["id"], "customer:B", "changed my mind")
    with pytest.raises(deals_mod.DealError):
        deals_mod.cancel(db, deal["id"], "customer:B", "again")


def test_cancel_endpoint_triggers_replan(tmp_path: Path) -> None:
    engine.CACHE_DIR = tmp_path / "cache"
    app = create_app(db_path=str(tmp_path / "api.db"), agent=no_llm, use_llm=False, expiry_interval=None, offline=False)
    with TestClient(app) as client:
        client.post("/demo/reset")
        run_id = client.post("/agents/run-night", params={"worker_id": "aslam"}).json()["run_id"]
        status = wait_done(client, run_id)
        deal_id = next(d["id"] for d in status["deals"] if d["status"] == "pending")
        client.post(f"/deals/{deal_id}/confirm", json={"user": "worker:aslam", "answer": "yes"})
        client.post(f"/deals/{deal_id}/confirm", json={"user": "customer:B", "answer": "yes"})
        assert client.get("/workers/aslam/plan").json()["confirmed_total"] == 1760

        r = client.post(f"/deals/{deal_id}/cancel", json={"user": "customer:B", "reason": "painter postponed"})
        assert r.status_code == 200
        body = r.json()
        assert body["deal"]["status"] == "cancelled" and body["short_by"] == 700
        assert body["replan_run_id"] and body["replan_run_id"] != run_id
        replan = wait_done(client, body["replan_run_id"])
        assert replan["status"] == "done"
        pending = [d for d in replan["deals"] if d["status"] == "pending"]
        assert pending and pending[0]["job_id"] == "job_C"                # B is gone, C is next best
        assert client.get("/workers/aslam/plan").json()["confirmed_total"] == 1100
        assert client.post(f"/deals/{deal_id}/cancel", json={"user": "customer:B"}).status_code == 409


# --- 3. offline replay --------------------------------------------------------------------


def test_save_and_replay_cached_run(db: Database, tmp_path: Path) -> None:
    run_id = run_negotiation("worker", "aslam", db=db, agent=no_llm, use_llm=False)
    path = save_cached_run(db, run_id, "worker", path=tmp_path / "worker.json")
    assert path.exists()
    original = db.get_log(run_id)

    fresh = Database(":memory:")
    reset(fresh)
    new_run = fresh.insert_run("worker_initiated", initiator="aslam")
    replay_cached_run(fresh, "worker", new_run, path=path, speed=1000, max_gap=0)

    replayed = fresh.get_log(new_run)
    assert len(replayed) == len(original)
    assert [m["type"] for m in replayed] == [m["type"] for m in original]
    assert all(m["run_id"] == new_run for m in replayed)
    deals = {d["status"]: d for d in fresh.list_deals(run_id=new_run)}
    assert deals["pending"]["job_id"] == "job_B" and deals["standby"]["job_id"] == "job_C"
    assert deals["pending"]["id"] != db.list_deals(run_id=run_id, status="pending")[0]["id"]
    notes = fresh.list_notifications(status="unread")
    assert {n["user_id"] for n in notes} == {"worker:aslam", "customer:B"}
    assert all(n["deal_id"] == deals["pending"]["id"] for n in notes)
    asks = [m for m in replayed if m["type"] == "ask_human"]
    assert all(m["deal_id"] == deals["pending"]["id"] for m in asks)
    run = fresh.get_run(new_run)
    assert run["status"] == "done" and run["summary"]["offline_replay"] is True
    assert run["summary"]["deal_id"] == deals["pending"]["id"]
    # The replayed deal can be confirmed like a real one.
    deals_mod.confirm(fresh, deals["pending"]["id"], "worker:aslam", "yes")
    assert deals_mod.confirm(fresh, deals["pending"]["id"], "customer:B", "yes")["booked"] is True
    fresh.close()


def test_replay_without_cache_marks_run_failed(db: Database, tmp_path: Path) -> None:
    run_id = db.insert_run("worker_initiated", initiator="aslam")
    replay_cached_run(db, "worker", run_id, path=tmp_path / "missing.json")
    assert db.get_run(run_id)["status"] == "failed"
    assert "no cached run" in db.get_log(run_id)[0]["text"]


def test_offline_mode_via_api(tmp_path: Path) -> None:
    engine.CACHE_DIR = tmp_path / "cache"
    online = create_app(db_path=str(tmp_path / "online.db"), agent=no_llm, use_llm=False, expiry_interval=None, offline=False)
    with TestClient(online) as client:
        client.post("/demo/reset")
        wait_done(client, client.post("/agents/run-night", params={"worker_id": "aslam"}).json()["run_id"])
        wait_done(client, client.post("/agents/run-job/job_D").json()["run_id"])
    assert (engine.CACHE_DIR / "worker.json").exists() and (engine.CACHE_DIR / "job.json").exists()

    def boom(*a, **k):
        raise AssertionError("offline mode must not call the agent")

    offline = create_app(db_path=str(tmp_path / "offline.db"), agent=boom, use_llm=False, expiry_interval=None, offline=True)
    with TestClient(offline) as client:
        assert client.get("/health").json()["offline_demo"] is True
        client.post("/demo/reset")
        started = client.post("/agents/run-night", params={"worker_id": "aslam"}).json()
        assert started["offline_replay"] is True
        status = wait_done(client, started["run_id"], timeout=60)
        assert status["status"] == "done" and status["summary"]["offline_replay"] is True
        deals = {d["status"]: d for d in status["deals"]}
        assert deals["pending"]["job_id"] == "job_B" and deals["standby"]["job_id"] == "job_C"
        log_b = client.get("/agents/log", params={"run_id": started["run_id"], "viewer": "customer:B"}).json()
        assert log_b["messages"] and all(m["to"] == "customer:B" or m["from"] == "customer:B" for m in log_b["messages"])
        job_run = client.post("/agents/run-job/job_D").json()
        assert wait_done(client, job_run["run_id"], timeout=60)["deals"][0]["worker_id"] in ("bilal", "kamran")
