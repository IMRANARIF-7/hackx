"""End-to-end tests for agents.engine with fake agent calls (no API)."""

import pytest

from agents.engine import run_negotiation
from agents.worker_agent import worker_limits
from backend.db import Database
from backend.seed import reset


def no_llm(*args, **kwargs):
    return None


@pytest.fixture()
def db() -> Database:
    database = Database(":memory:")
    reset(database)
    yield database
    database.close()


def passed_priced(messages):
    return [m for m in messages if m["status"] == "passed" and m.get("price") is not None
            and m["type"] in ("work_request", "job_request", "offer", "counter", "accept")]


# --- scenario 1: worker-initiated --------------------------------------------------


@pytest.fixture()
def run1(db: Database) -> str:
    return run_negotiation("worker", "aslam", db=db, agent=no_llm, use_llm=False)


def test_scenario_1_run_completes(db: Database, run1: str) -> None:
    run = db.get_run(run1)
    assert run["status"] == "done"
    assert run["mode"] == "worker_initiated" and run["initiator"] == "aslam"
    assert run["summary"]["chosen_job"] == "job_B"
    assert run["summary"]["standby_job"] == "job_C"


def test_scenario_1_a_is_blocked(db: Database, run1: str) -> None:
    blocked = [m for m in db.get_log(run1) if m["type"] == "blocked"]
    assert blocked, "expected a referee block"
    a = [m for m in blocked if m["job_id"] == "job_A"]
    assert a and a[0]["from"] == "referee" and a[0]["to"] == "customer:A"
    assert "below the fair minimum Rs 610" in a[0]["text"]
    # Nothing was ever delivered on job_A, and A was told the public fair minimum.
    assert not [m for m in db.get_log(run1) if m["job_id"] == "job_A" and m["from"].startswith("worker:")]
    advice = [m for m in db.get_log(run1, viewer="customer:A") if m["type"] == "system"]
    assert advice and "below the fair minimum of Rs 610" in advice[0]["text"]


def test_scenario_1_b_chosen_and_c_standby(db: Database, run1: str) -> None:
    deals = {d["status"]: d for d in db.list_deals(run_id=run1)}
    assert set(deals) == {"pending", "standby"}
    pending, standby = deals["pending"], deals["standby"]
    assert pending["job_id"] == "job_B" and pending["customer_id"] == "B" and pending["worker_id"] == "aslam"
    assert 650 <= pending["price"] <= 700
    assert pending["price"] >= pending["fair_min"] == 610
    assert standby["job_id"] == "job_C" and standby["price"] >= standby["fair_min"] == 700
    assert (pending["start_time"], pending["end_time"]) == ("14:00", "16:30")

    decision = [m for m in db.get_log(run1) if m["type"] == "decision" and m["from"] == "worker:aslam"]
    assert len(decision) == 1 and decision[0]["job_id"] == "job_B" and "painting" in decision[0]["text"]


def test_scenario_1_notifications_and_ask_human(db: Database, run1: str) -> None:
    pending = db.list_deals(run_id=run1, status="pending")[0]
    notes = db.list_notifications(status="unread")
    assert {n["user_id"] for n in notes} == {"worker:aslam", "customer:B"}
    assert all(n["deal_id"] == pending["id"] for n in notes)
    worker_note = next(n for n in notes if n["user_id"] == "worker:aslam")
    assert worker_note["body"].startswith("Job today 14:00-16:30, Model Town, Rs ")
    assert worker_note["body"].endswith("Accept?")
    customer_note = next(n for n in notes if n["user_id"] == "customer:B")
    assert customer_note["body"].startswith("Worker found: Aslam, rated 4.8, Rs ")
    assert customer_note["body"].endswith("Book?")
    assert all(n["expires_at"] > n["created_at"] for n in notes)
    asks = [m for m in db.get_log(run1) if m["type"] == "ask_human"]
    assert {m["to"] for m in asks} == {"worker:aslam", "customer:B"}
    assert all(m["deal_id"] == pending["id"] for m in asks)


def test_scenario_1_rounds_capped_and_settled(db: Database, run1: str) -> None:
    log = db.get_log(run1)
    agent_msgs = [m for m in log if m["from"].startswith(("worker:", "customer:")) and m["type"] != "decision"]
    assert max(m["round"] for m in agent_msgs) <= 3
    settled = [m for m in log if m["from"] == "referee" and m["type"] == "decision"]
    assert {m["job_id"] for m in settled} == {"job_B", "job_C"}
    assert {m["price"] for m in settled if m["job_id"] == "job_B"} == {660}
    assert {m["price"] for m in settled if m["job_id"] == "job_C"} == {750}


def test_scenario_1_log_viewers(db: Database, run1: str) -> None:
    for_b = db.get_log(run1, viewer="customer:B")
    assert for_b and all(m["from"] == "customer:B" or m["to"] == "customer:B" for m in for_b)
    assert not any(m["job_id"] in ("job_A", "job_C") for m in for_b)
    for_c = db.get_log(run1, viewer="customer:C")
    assert not any(m["job_id"] == "job_B" for m in for_c)
    for_aslam = db.get_log(run1, viewer="worker:aslam")
    assert any(m["type"] == "blocked" for m in for_aslam)   # referee note on his thread


# --- scenario 2: customer-initiated ------------------------------------------------


@pytest.fixture()
def run2(db: Database) -> str:
    return run_negotiation("job", "job_D", db=db, agent=no_llm, use_llm=False)


def test_scenario_2_bilal_chosen(db: Database, run2: str) -> None:
    run = db.get_run(run2)
    assert run["status"] == "done" and run["mode"] == "customer_initiated"
    deals = {d["status"]: d for d in db.list_deals(run_id=run2)}
    assert deals["pending"]["worker_id"] == "bilal"
    assert 600 <= deals["pending"]["price"] <= 650
    assert deals["pending"]["fair_min"] == 580
    assert deals["standby"]["worker_id"] == "kamran"
    assert deals["standby"]["price"] >= deals["standby"]["fair_min"] == 680


def test_scenario_2_javed_filtered_out(db: Database, run2: str) -> None:
    log = db.get_log(run2)
    assert not any("javed" in (m["from"] + m["to"]) for m in log)
    contacted = next(m for m in log if m["type"] == "system" and "Contacted" in m["text"])
    assert "Bilal" in contacted["text"] and "Kamran" in contacted["text"] and "Javed" not in contacted["text"]


def test_scenario_2_notifications(db: Database, run2: str) -> None:
    notes = db.list_notifications(status="unread")
    assert {n["user_id"] for n in notes} == {"worker:bilal", "customer:D"}
    body = next(n for n in notes if n["user_id"] == "worker:bilal")["body"]
    assert body.startswith("Job tomorrow 10:00-11:00, DHA Phase 6, Rs ")


# --- invariants on both scenarios --------------------------------------------------


@pytest.mark.parametrize("mode,target", [("worker", "aslam"), ("job", "job_D")])
def test_no_price_below_fair_min_is_ever_delivered_or_booked(db: Database, mode: str, target: str) -> None:
    run_id = run_negotiation(mode, target, db=db, agent=no_llm, use_llm=False)
    for m in passed_priced(db.get_log(run_id)):
        assert m["price"] >= m["fair_min"], m
    for d in db.list_deals(run_id=run_id):
        assert d["price"] >= d["fair_min"], d


@pytest.mark.parametrize("mode,target", [("worker", "aslam"), ("job", "job_D")])
def test_no_message_reveals_an_owner_limit(db: Database, mode: str, target: str) -> None:
    run_id = run_negotiation(mode, target, db=db, agent=no_llm, use_llm=False)
    for m in db.get_log(run_id):
        text = m["text"]
        if m["from"].startswith("worker:"):
            worker = db.get_worker(m["from"].split(":")[1])
            job = db.get_job(m["job_id"]) if m.get("job_id") else None
            if job:
                _, lowest = worker_limits(worker, {"hours": job["hours"], "fair_min": m["fair_min"] or 0})
                assert str(lowest) not in text, m
            assert str(int(worker["lowest_per_hour"])) not in text, m
        if m["from"].startswith("customer:"):
            customer_id = m["from"].split(":")[1]
            for job in db.list_jobs(customer_id=customer_id):
                assert f"Rs {int(job['max_fee'])}" not in text, m
                assert f"{int(job['max_fee'])} " not in text, m


def test_every_step_is_logged(db: Database) -> None:
    run_id = run_negotiation("worker", "aslam", db=db, agent=no_llm, use_llm=False)
    types = {m["type"] for m in db.get_log(run_id)}
    assert {"system", "blocked", "work_request", "counter", "decision", "ask_human"} <= types
    assert all(m["run_id"] == run_id and m["created_at"] for m in db.get_log(run_id))


# --- Claude path and failure path --------------------------------------------------


def test_fake_llm_decision_is_honoured(db: Database) -> None:
    """A fake Claude that accepts B's first counter and picks C as the standby."""

    def smart(system_prompt, context, info_tools):
        stage = context["stage"]
        if "worker" in context and stage == "reply":
            opt = context["options"][0]
            if opt["job_id"] == "job_B" and opt["last_price"]:
                return {"type": "accept", "price": opt["last_price"], "job_id": "job_B",
                        "text": "Done, Aslam will be there at 14:00.", "reasons": ["teaches painting"],
                        "standby_job_id": None}
        if "worker" in context and stage == "decision":
            return {"type": "decision", "price": None, "job_id": "job_B", "standby_job_id": "job_C",
                    "text": "Painting with Ustad Rafiq teaches Aslam the trade; brick shifting is standby.",
                    "reasons": ["learning", "fair pay"]}
        return None   # everything else: rules

    run_id = run_negotiation("worker", "aslam", db=db, agent=smart, use_llm=False)
    log = db.get_log(run_id)
    accept = [m for m in log if m["type"] == "accept" and m["from"] == "worker:aslam"]
    assert accept and accept[0]["price"] == 680 and accept[0]["job_id"] == "job_B"
    deals = {d["status"]: d for d in db.list_deals(run_id=run_id)}
    assert deals["pending"]["job_id"] == "job_B" and deals["pending"]["price"] == 680
    assert deals["standby"]["job_id"] == "job_C"
    decision = next(m for m in log if m["type"] == "decision" and m["from"] == "worker:aslam")
    assert "Ustad Rafiq" in decision["text"]


def test_leaky_llm_text_is_cleaned_in_log(db: Database) -> None:
    def leaky(system_prompt, context, info_tools):
        if "worker" in context and context["stage"] == "request":
            return {"type": "work_request", "price": 700, "job_id": context["options"][0]["job_id"],
                    "text": "Aslam asks 700 but his lowest is Rs 613 honestly.", "reasons": [],
                    "standby_job_id": None}
        return None

    run_id = run_negotiation("worker", "aslam", db=db, agent=leaky, use_llm=False)
    requests = [m for m in db.get_log(run_id) if m["type"] == "work_request" and m["job_id"] == "job_B"]
    assert requests and all("613" not in m["text"] for m in requests)
    assert all("[withheld]" in m["text"] for m in requests)


def test_unknown_target_marks_run_failed(db: Database) -> None:
    run_id = run_negotiation("worker", "nobody", db=db, agent=no_llm, use_llm=False)
    run = db.get_run(run_id)
    assert run["status"] == "failed"
    assert "unknown worker" in run["summary"]["error"]
    failures = [m for m in db.get_log(run_id) if m["type"] == "system" and "Run failed" in m["text"]]
    assert len(failures) == 1


def test_held_job_never_negotiates(db: Database) -> None:
    db.update_job("job_D", description="Come alone at night, we will pay later")
    run_id = run_negotiation("job", "job_D", db=db, agent=no_llm, use_llm=False)
    run = db.get_run(run_id)
    assert run["status"] == "done" and run["summary"]["held"] is True
    assert db.get_job("job_D")["status"] == "held"
    log = db.get_log(run_id)
    assert len(log) == 1 and log[0]["type"] == "system" and "NGO review" in log[0]["text"]
    assert db.list_deals(run_id=run_id) == []


def test_flagged_job_is_skipped_in_worker_mode(db: Database) -> None:
    db.update_job("job_C", description="Bring your CNIC and pay a registration fee first")
    run_id = run_negotiation("worker", "aslam", db=db, agent=no_llm, use_llm=False)
    log = db.get_log(run_id)
    assert not any(m["job_id"] == "job_C" and m["from"].startswith("worker:") for m in log)
    assert any(m["type"] == "system" and "NGO review" in m["text"] for m in log)
    assert db.get_run(run_id)["summary"]["chosen_job"] == "job_B"
    assert db.list_deals(run_id=run_id, status="standby") == []
