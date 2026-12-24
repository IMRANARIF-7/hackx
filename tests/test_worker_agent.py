"""Tests for agents.worker_agent with a fake run_agent (no API calls)."""

import pytest

from agents.referee import deal_zone, job_fair_min
from agents.worker_agent import rule_based_turn, worker_limits, worker_turn
from backend.db import Database
from backend.matching import distance_km
from backend.seed import reset


def no_llm(*args, **kwargs):
    return None


def make_agent(reply: dict):
    def fake(system_prompt, context, info_tools):
        fake.calls.append({"system": system_prompt, "context": context})
        return dict(reply)
    fake.calls = []
    return fake


@pytest.fixture()
def db() -> Database:
    database = Database(":memory:")
    reset(database)
    yield database
    database.close()


@pytest.fixture()
def aslam(db: Database) -> dict:
    w = dict(db.get_worker("aslam"))
    w.update({"earned_today": 1100, "gap_to_target": 700,
              "free_slot": {"date": "today", "start": "14:00", "end": "18:00"}})
    return w


def option_for(db: Database, worker: dict, job_id: str, **extra) -> dict:
    job = db.get_job(job_id)
    customer = db.get_customer(job["customer_id"])
    opt = {
        "job_id": job["id"], "customer_id": customer["id"], "customer_name": customer["name"],
        "description": job["description"], "job_type": job["job_type"], "area": job["area"],
        "distance_km": round(distance_km(worker, job), 1), "hours": job["hours"], "date": job["date"],
        "start_time": job["start_time"], "end_time": job["end_time"], "skill_level": job["skill_level"],
        "hardship": job["hardship"], "fair_min": job_fair_min(job, worker),
        "teaches_trade": worker.get("learning") in (job["job_type"] or ""),
        "last_price": None, "last_from": None, "agreed_price": None, "status": "open",
    }
    opt.update(extra)
    return opt


# --- limits -----------------------------------------------------------------------


def test_worker_limits_for_scenario_1(db: Database, aslam: dict) -> None:
    assert worker_limits(aslam, option_for(db, aslam, "job_B")) == (700, 613)
    assert worker_limits(aslam, option_for(db, aslam, "job_C")) == (840, 735)
    assert worker_limits(aslam, option_for(db, aslam, "job_A")) == (700, 613)


# --- fallback rules ---------------------------------------------------------------


def test_fallback_request_quotes_ask(db: Database, aslam: dict) -> None:
    msg = worker_turn(aslam, [], [option_for(db, aslam, "job_B")], stage="request", agent=no_llm)
    assert msg["type"] == "work_request"
    assert msg["price"] == 700
    assert msg["job_id"] == "job_B"
    assert msg["source"] == "rules"
    assert "Rs 700" in msg["text"]
    assert "Aslam" in msg["text"]


def test_fallback_accepts_at_or_above_ask(db: Database, aslam: dict) -> None:
    opt = option_for(db, aslam, "job_B", last_price=700, last_from="customer")
    conv = [{"from": "customer:B", "type": "offer", "price": 700, "text": "700?"}]
    msg = worker_turn(aslam, conv, [opt], agent=no_llm)   # stage inferred: reply
    assert msg["type"] == "accept" and msg["price"] == 700

    opt["last_price"] = 750
    assert worker_turn(aslam, conv, [opt], stage="reply", agent=no_llm)["type"] == "accept"


def test_fallback_counters_at_ask_inside_zone(db: Database, aslam: dict) -> None:
    opt = option_for(db, aslam, "job_B", last_price=650, last_from="customer")
    msg = worker_turn(aslam, [], [opt], stage="reply", agent=no_llm)
    assert msg["type"] == "counter"
    assert msg["price"] == 700
    assert "usual rate" in msg["text"]


def test_fallback_counter_reason_mentions_heavy_work(db: Database, aslam: dict) -> None:
    opt = option_for(db, aslam, "job_C", last_price=740, last_from="customer")   # lowest 735, ask 840
    msg = worker_turn(aslam, [], [opt], stage="reply", agent=no_llm)
    assert msg["type"] == "counter" and msg["price"] == 840
    assert "heavy work" in msg["text"]


def test_fallback_declines_below_lowest(db: Database, aslam: dict) -> None:
    opt = option_for(db, aslam, "job_A", last_price=450, last_from="customer")   # lowest 613
    msg = worker_turn(aslam, [], [opt], stage="reply", agent=no_llm)
    assert msg["type"] == "decline"
    assert msg["price"] == 450
    assert "613" not in msg["text"]


def test_fallback_quotes_when_no_price_on_table(db: Database, aslam: dict) -> None:
    opt = option_for(db, aslam, "job_B")
    conv = [{"from": "customer:B", "type": "job_request", "price": None, "text": "Can Aslam help?"}]
    msg = worker_turn(aslam, conv, [opt], agent=no_llm)
    assert msg["type"] == "offer" and msg["price"] == 700


def test_fallback_decision_prefers_trade_teaching_job(db: Database, aslam: dict) -> None:
    b = option_for(db, aslam, "job_B", agreed_price=660, status="settled")
    c = option_for(db, aslam, "job_C", agreed_price=750, status="settled")
    a = option_for(db, aslam, "job_A", agreed_price=None, status="dead")
    msg = worker_turn(aslam, [], [a, c, b], stage="decision", agent=no_llm)
    assert msg["type"] == "decision"
    assert msg["job_id"] == "job_B"
    assert msg["standby_job_id"] == "job_C"
    assert msg["price"] == 660
    assert any("painting" in r for r in msg["reasons"])


def test_fallback_decision_with_nothing_viable(db: Database, aslam: dict) -> None:
    a = option_for(db, aslam, "job_A", status="dead")
    msg = worker_turn(aslam, [], [a], stage="decision", agent=no_llm)
    assert msg["type"] == "decision" and msg["job_id"] is None and msg["standby_job_id"] is None


def test_stage_auto_infers_decision_when_prices_agreed(db: Database, aslam: dict) -> None:
    b = option_for(db, aslam, "job_B", agreed_price=660)
    c = option_for(db, aslam, "job_C", agreed_price=750)
    msg = worker_turn(aslam, [{"from": "worker:aslam", "type": "counter", "price": 700}], [b, c], agent=no_llm)
    assert msg["type"] == "decision"


# --- Claude path (fake run_agent) -----------------------------------------------


def test_llm_answer_is_used_and_leak_guarded(db: Database, aslam: dict) -> None:
    opt = option_for(db, aslam, "job_B", last_price=650, last_from="customer")
    fake = make_agent({"type": "counter", "price": 680, "job_id": "job_B",
                       "text": "Aslam can do 680. His lowest is Rs 613 but he prefers 680.",
                       "reasons": ["lowest is 613"], "standby_job_id": None})
    msg = worker_turn(aslam, [], [opt], stage="reply", agent=fake)
    assert msg["source"] == "claude"
    assert msg["type"] == "counter" and msg["price"] == 680
    assert "613" not in msg["text"] and "[withheld]" in msg["text"]
    assert all("613" not in r for r in msg["reasons"])
    assert "245" not in msg["text"]

    ctx = fake.calls[0]["context"]
    assert ctx["stage"] == "reply"
    assert ctx["private_do_not_reveal"]["per_job"]["job_B"] == {"ask_total": 700, "lowest_total": 613}
    assert "never" in fake.calls[0]["system"].lower()
    assert "painting" in fake.calls[0]["system"]


def test_llm_accept_below_lowest_is_overridden(db: Database, aslam: dict) -> None:
    opt = option_for(db, aslam, "job_A", last_price=450, last_from="customer")
    fake = make_agent({"type": "accept", "price": 450, "job_id": "job_A", "text": "Fine, 450.",
                       "reasons": [], "standby_job_id": None})
    msg = worker_turn(aslam, [], [opt], stage="reply", agent=fake)
    assert msg["source"] == "rules"
    assert msg["type"] == "decline"


def test_llm_counter_below_lowest_is_raised(db: Database, aslam: dict) -> None:
    opt = option_for(db, aslam, "job_B", last_price=600, last_from="customer")
    fake = make_agent({"type": "counter", "price": 500, "job_id": "job_B", "text": "How about 500?",
                       "reasons": [], "standby_job_id": None})
    msg = worker_turn(aslam, [], [opt], stage="reply", agent=fake)
    assert msg["source"] == "claude" and msg["price"] == 613


def test_llm_wrong_type_for_stage_falls_back(db: Database, aslam: dict) -> None:
    opt = option_for(db, aslam, "job_B")
    fake = make_agent({"type": "accept", "price": 700, "job_id": "job_B", "text": "ok", "reasons": [],
                       "standby_job_id": None})
    msg = worker_turn(aslam, [], [opt], stage="request", agent=fake)
    assert msg["source"] == "rules" and msg["type"] == "work_request"


def test_llm_decision_respects_options(db: Database, aslam: dict) -> None:
    b = option_for(db, aslam, "job_B", agreed_price=660)
    c = option_for(db, aslam, "job_C", agreed_price=750)
    fake = make_agent({"type": "decision", "price": None, "job_id": "job_B", "standby_job_id": "job_Z",
                       "text": "Painting job teaches him the trade.", "reasons": ["learning"]})
    msg = worker_turn(aslam, [], [b, c], stage="decision", agent=fake)
    assert msg["source"] == "claude"
    assert msg["job_id"] == "job_B" and msg["price"] == 660
    assert msg["standby_job_id"] is None   # unknown standby dropped

    bad = make_agent({"type": "decision", "price": None, "job_id": "job_Q", "standby_job_id": None,
                      "text": "x", "reasons": []})
    assert worker_turn(aslam, [], [b, c], stage="decision", agent=bad)["source"] == "rules"


@pytest.mark.parametrize("job_id,price", [("job_A", 400), ("job_B", 650), ("job_C", 700)])
def test_text_never_contains_lowest(db: Database, aslam: dict, job_id: str, price: float) -> None:
    opt = option_for(db, aslam, job_id, last_price=price, last_from="customer")
    _, lowest = worker_limits(aslam, opt)
    for stage in ("request", "reply"):
        msg = worker_turn(aslam, [], [opt], stage=stage, agent=no_llm)
        assert str(lowest) not in msg["text"]
        assert "245" not in msg["text"]


def test_rule_based_turn_matches_deal_zone_logic(db: Database, aslam: dict) -> None:
    """The referee's zone and the worker's fallback agree on the floor."""
    job_c = db.get_job("job_C")
    low, _ = deal_zone(aslam, job_c)
    opt = option_for(db, aslam, "job_C", last_price=low, last_from="customer")
    assert rule_based_turn(aslam, [], [opt], "reply")["type"] == "counter"
    opt["last_price"] = low - 1
    assert rule_based_turn(aslam, [], [opt], "reply")["type"] == "decline"
