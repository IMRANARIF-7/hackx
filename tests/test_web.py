"""Tests for the web app's endpoints and for private price limits."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import agents.engine as engine
from backend.main import create_app
from tests.test_api import wait_done


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(engine, "CACHE_DIR", tmp_path / "cached_runs")
    app = create_app(db_path=str(tmp_path / "web.db"), agent=lambda *a, **k: None, use_llm=False,
                     expiry_interval=None, offline=False)
    with TestClient(app) as c:
        c.post("/demo/reset")
        yield c


def test_web_app_is_served(client: TestClient) -> None:
    for path in ("/", "/live/"):
        page = client.get(path)
        assert page.status_code == 200 and "Poori Dihari" in page.text


def test_people_has_no_private_fields(client: TestClient) -> None:
    people = client.get("/people").json()
    assert {w["id"] for w in people["workers"]} == {"aslam", "bilal", "kamran", "javed"}
    assert all(set(p) == {"id", "name", "area"} for p in people["workers"] + people["customers"])


def test_fair_price_quote(client: TestClient) -> None:
    assert client.get("/fair-price", params={"hours": 2.5, "skill": "helper"}).json() == {"fair_min": 610}
    heavy = client.get("/fair-price", params={"hours": 3, "skill": "unskilled", "hardship": ["heavy"]})
    assert heavy.json() == {"fair_min": 700}
    assert client.get("/fair-price", params={"hours": 0, "skill": "helper"}).status_code == 422


def test_booking_appears_only_after_both_say_yes(client: TestClient) -> None:
    run = client.post("/agents/run-night", params={"worker_id": "aslam"}).json()
    deal_id = wait_done(client, run["run_id"])["summary"]["deal_id"]
    client.post(f"/deals/{deal_id}/confirm", json={"user": "worker:aslam", "answer": "yes"})
    assert client.get("/bookings", params={"user": "worker:aslam"}).json() == []
    client.post(f"/deals/{deal_id}/confirm", json={"user": "customer:B", "answer": "yes"})
    booking = client.get("/bookings", params={"user": "worker:aslam"}).json()[0]
    assert booking["deal_id"] == deal_id and booking["address"].startswith("House 45")


def test_log_never_reveals_the_other_sides_limit(client: TestClient) -> None:
    run = client.post("/agents/run-night", params={"worker_id": "aslam"}).json()
    wait_done(client, run["run_id"])

    def text(viewer: str) -> str:
        log = client.get("/agents/log", params={"run_id": run["run_id"], "viewer": viewer}).json()
        return " ".join(m["text"] for m in log["messages"])

    worker_view, customer_view = text("worker:aslam"), text("customer:A")
    assert "450" not in worker_view and "163" not in worker_view     # customer A's max, and the gap
    assert "613" not in customer_view and "163" not in customer_view  # Aslam's lowest, and the gap
    assert "middle" not in worker_view                               # would let him calculate B's max


def test_rules_only_run_is_not_cached(client: TestClient) -> None:
    run = client.post("/agents/run-night", params={"worker_id": "aslam"}).json()
    wait_done(client, run["run_id"])
    for t in client.app.state.settings["threads"]:
        t.join(timeout=5)
    assert not (engine.CACHE_DIR / "worker.json").exists()


def test_skilled_job_only_matches_the_right_trade(tmp_path: Path) -> None:
    from backend.matching import match_workers_for_job
    from backend.seed import reset

    db = reset(path=str(tmp_path / "trade.db"))
    job = db.get_job("job_D")
    assert {m["worker"]["id"] for m in match_workers_for_job(db, job)} == {"bilal", "kamran"}
    assert match_workers_for_job(db, {**job, "job_type": "electrical"}) == []
    db.close()
