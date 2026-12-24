"""Tests for agents.customer_agent with a fake run_agent (no API calls)."""

import pytest

from agents.customer_agent import customer_limits, customer_turn, rule_based_turn
from agents.referee import job_fair_min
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
def d(db: Database) -> dict:
    return db.get_customer("D")


@pytest.fixture()
def job_d(db: Database) -> dict:
    return db.get_job("job_D")


def option_for(db: Database, job: dict, worker_id: str, **extra) -> dict:
    w = db.get_worker(worker_id)
    opt = {
        "option_id": w["id"], "worker_id": w["id"], "worker_name": w["name"], "skill_level": w["skill_level"],
        "skills": w["skills"], "rating": w["rating"], "jobs_done": w["jobs_done"], "verified": w["verified"],
        "area": w["area"], "distance_km": round(distance_km(w, job), 1), "transport": w["transport"],
        "fair_min": job_fair_min(job, w), "last_price": None, "last_from": None,
        "agreed_price": None, "status": "open",
    }
    opt.update(extra)
    return opt


# --- limits and fallback -------------------------------------------------------------


def test_customer_limits(job_d: dict) -> None:
    assert customer_limits(job_d) == (600, 700)


def test_fallback_request_sends_opening_offer(db: Database, d: dict, job_d: dict) -> None:
    msg = customer_turn(d, job_d, [], [option_for(db, job_d, "bilal")], stage="request", agent=no_llm)
    assert msg["type"] == "job_request" and msg["price"] == 600
    assert msg["job_id"] == "bilal"
    assert "Rs 600" in msg["text"] and "Bilal" in msg["text"]
    assert "700" not in msg["text"]
    assert msg["source"] == "rules"


def test_fallback_accepts_at_or_below_offer(db: Database, d: dict, job_d: dict) -> None:
    opt = option_for(db, job_d, "bilal", last_price=600, last_from="worker")
    conv = [{"from": "worker:bilal", "type": "offer", "price": 600, "text": "600"}]
    msg = customer_turn(d, job_d, conv, [opt], agent=no_llm)   # stage inferred: reply
    assert msg["type"] == "accept" and msg["price"] == 600
    opt["last_price"] = 580
    assert customer_turn(d, job_d, conv, [opt], stage="reply", agent=no_llm)["type"] == "accept"


def test_fallback_counters_halfway_within_max(db: Database, d: dict, job_d: dict) -> None:
    opt = option_for(db, job_d, "bilal", last_price=690, last_from="worker")
    msg = customer_turn(d, job_d, [], [opt], stage="reply", agent=no_llm)
    assert msg["type"] == "counter"
    assert msg["price"] == 650          # round_up_to_10((600 + 700) / 2)
    assert "700" not in msg["text"]


def test_fallback_counter_never_below_fair_min(db: Database, d: dict, job_d: dict) -> None:
    # Kamran's fair_min is 680 (travel), so the halfway point 650 is lifted to 680,
    # which already meets his 680 quote -> accept.
    opt = option_for(db, job_d, "kamran", last_price=680, last_from="worker")
    assert opt["fair_min"] == 680
    msg = customer_turn(d, job_d, [], [opt], stage="reply", agent=no_llm)
    assert msg["type"] == "accept" and msg["price"] == 680


def test_fallback_declines_above_max(db: Database, d: dict, job_d: dict) -> None:
    opt = option_for(db, job_d, "kamran", last_price=750, last_from="worker")
    msg = customer_turn(d, job_d, [], [opt], stage="reply", agent=no_llm)
    assert msg["type"] == "decline" and msg["price"] == 750
    assert "700" not in msg["text"]


def test_fallback_offer_when_worker_asks_for_work(db: Database, aslam_b=None) -> None:
    b = db.get_customer("B")
    job_b = db.get_job("job_B")
    aslam = db.get_worker("aslam")
    opt = {"option_id": "aslam", "worker_id": "aslam", "worker_name": "Aslam", "rating": 4.8,
           "jobs_done": 46, "distance_km": 3.1, "fair_min": job_fair_min(job_b, aslam),
           "last_price": None, "agreed_price": None, "status": "open"}
    conv = [{"from": "worker:aslam", "type": "work_request", "price": None, "text": "Free at 14:00"}]
    msg = customer_turn(b, job_b, conv, [opt], agent=no_llm)
    assert msg["type"] == "offer" and msg["price"] == 650


def test_fallback_decision_prefers_rating_and_distance(db: Database, d: dict, job_d: dict) -> None:
    bilal = option_for(db, job_d, "bilal", agreed_price=600, status="accepted")
    kamran = option_for(db, job_d, "kamran", agreed_price=690, status="settled")
    msg = customer_turn(d, job_d, [], [kamran, bilal], stage="decision", agent=no_llm)
    assert msg["type"] == "decision"
    assert msg["job_id"] == "bilal" and msg["standby_job_id"] == "kamran"
    assert msg["price"] == 600
    assert any("4.9" in r for r in msg["reasons"])


def test_fallback_decision_with_nothing_viable(db: Database, d: dict, job_d: dict) -> None:
    opt = option_for(db, job_d, "bilal", status="dead")
    msg = customer_turn(d, job_d, [], [opt], stage="decision", agent=no_llm)
    assert msg["job_id"] is None and msg["standby_job_id"] is None


# --- Claude path (fake run_agent) ------------------------------------------------------


def test_llm_answer_is_used_and_max_is_guarded(db: Database, d: dict, job_d: dict) -> None:
    opt = option_for(db, job_d, "bilal", last_price=650, last_from="worker")
    fake = make_agent({"type": "counter", "price": 620, "job_id": "bilal",
                       "text": "We can do 620; our max is Rs 700 but let's meet at 620.",
                       "reasons": ["max is 700"], "standby_job_id": None})
    msg = customer_turn(d, job_d, [], [opt], stage="reply", agent=fake)
    assert msg["source"] == "claude" and msg["type"] == "counter" and msg["price"] == 620
    assert "700" not in msg["text"] and "[withheld]" in msg["text"]
    assert all("700" not in r for r in msg["reasons"])
    ctx = fake.calls[0]["context"]
    assert ctx["private_do_not_reveal"] == {"max_fee": 700}
    assert ctx["opening_offer"] == 600
    assert "fair minimum" in fake.calls[0]["system"]


def test_llm_accept_above_max_is_overridden(db: Database, d: dict, job_d: dict) -> None:
    opt = option_for(db, job_d, "kamran", last_price=750, last_from="worker")
    fake = make_agent({"type": "accept", "price": 750, "job_id": "kamran", "text": "Deal.",
                       "reasons": [], "standby_job_id": None})
    msg = customer_turn(d, job_d, [], [opt], stage="reply", agent=fake)
    assert msg["source"] == "rules" and msg["type"] == "decline"


def test_llm_counter_is_clamped_to_fair_min_and_max(db: Database, d: dict, job_d: dict) -> None:
    opt = option_for(db, job_d, "kamran", last_price=700, last_from="worker")   # fair_min 680
    low = make_agent({"type": "counter", "price": 500, "job_id": "kamran", "text": "500?",
                      "reasons": [], "standby_job_id": None})
    assert customer_turn(d, job_d, [], [opt], stage="reply", agent=low)["price"] == 680
    high = make_agent({"type": "counter", "price": 900, "job_id": "kamran", "text": "900?",
                       "reasons": [], "standby_job_id": None})
    assert customer_turn(d, job_d, [], [opt], stage="reply", agent=high)["price"] == 700


def test_llm_wrong_type_for_stage_falls_back(db: Database, d: dict, job_d: dict) -> None:
    fake = make_agent({"type": "accept", "price": 600, "job_id": "bilal", "text": "ok",
                       "reasons": [], "standby_job_id": None})
    msg = customer_turn(d, job_d, [], [option_for(db, job_d, "bilal")], stage="request", agent=fake)
    assert msg["source"] == "rules" and msg["type"] == "job_request"


def test_llm_decision_respects_options(db: Database, d: dict, job_d: dict) -> None:
    bilal = option_for(db, job_d, "bilal", agreed_price=600)
    kamran = option_for(db, job_d, "kamran", agreed_price=690)
    fake = make_agent({"type": "decision", "price": None, "job_id": "bilal", "standby_job_id": "nobody",
                       "text": "Bilal is closer and better rated.", "reasons": ["rating"]})
    msg = customer_turn(d, job_d, [], [bilal, kamran], stage="decision", agent=fake)
    assert msg["source"] == "claude" and msg["job_id"] == "bilal" and msg["price"] == 600
    assert msg["standby_job_id"] is None
    bad = make_agent({"type": "decision", "price": None, "job_id": "javed", "standby_job_id": None,
                      "text": "x", "reasons": []})
    assert customer_turn(d, job_d, [], [bilal, kamran], stage="decision", agent=bad)["source"] == "rules"


@pytest.mark.parametrize("price", [580, 600, 650, 690, 750])
def test_text_never_contains_max(db: Database, d: dict, job_d: dict, price: float) -> None:
    opt = option_for(db, job_d, "bilal", last_price=price, last_from="worker")
    for stage in ("request", "reply"):
        msg = customer_turn(d, job_d, [], [opt], stage=stage, agent=no_llm)
        assert "700" not in msg["text"], msg


def test_rule_based_turn_direct(db: Database, d: dict, job_d: dict) -> None:
    opt = option_for(db, job_d, "bilal", last_price=700, last_from="worker")
    msg = rule_based_turn(d, job_d, [], [opt], "reply")
    assert msg["type"] == "counter" and msg["price"] == 650
