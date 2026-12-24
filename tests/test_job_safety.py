"""Tests for the job safety screen in agents.referee and the agents.llm wrapper."""

import pytest

import agents.referee as referee
from agents.llm import parse_json
from agents.referee import check_job_safety, keyword_safety_check, screen_job
from backend.db import Database
from backend.seed import reset

SAFE_POSTS = [
    "Helper needed for Ustad Rafiq's painting job in Model Town, 2.5 hours from 2pm, "
    "Rs 650 paid in cash at the end, paint and brushes provided.",
    "Kitchen tap is leaking, need a skilled plumber for about 1 hour tomorrow at 10am, "
    "DHA Phase 6. Tools provided. Payment on completion.",
    "Garden weeding and grass cutting, DHA Phase 5, 2 hours in the morning, Rs 450.",
]

SUSPICIOUS_POSTS = [
    "Come alone at night to the warehouse behind the petrol pump, we will pay you later.",
    "Bring your CNIC card number and pay Rs 500 registration fee before starting the job.",
    "Fix the main electric line on the pole outside, no electrician needed, just climb up.",
]


@pytest.fixture()
def db() -> Database:
    database = Database(":memory:")
    reset(database)
    yield database
    database.close()


@pytest.fixture()
def no_llm(monkeypatch: pytest.MonkeyPatch) -> None:
    """Simulate Claude being unavailable (no key, timeout, error)."""
    monkeypatch.setattr(referee, "ask_claude_json", lambda *a, **k: None)


# --- keyword fallback ---------------------------------------------------------


@pytest.mark.parametrize("post", SAFE_POSTS)
def test_safe_posts_pass_keyword_check(post: str) -> None:
    verdict = keyword_safety_check(post)
    assert verdict["flag"] is False
    assert verdict["source"] == "keywords"


@pytest.mark.parametrize("post", SUSPICIOUS_POSTS)
def test_suspicious_posts_fail_keyword_check(post: str) -> None:
    verdict = keyword_safety_check(post)
    assert verdict["flag"] is True
    assert verdict["reason"].startswith("Post ")


def test_suspicious_reasons_are_specific() -> None:
    assert "come alone" in keyword_safety_check(SUSPICIOUS_POSTS[0])["reason"]
    assert "deferred" in keyword_safety_check(SUSPICIOUS_POSTS[0])["reason"]
    assert "ID card" in keyword_safety_check(SUSPICIOUS_POSTS[1])["reason"]
    assert "money upfront" in keyword_safety_check(SUSPICIOUS_POSTS[1])["reason"]
    assert "dangerous" in keyword_safety_check(SUSPICIOUS_POSTS[2])["reason"]


@pytest.mark.parametrize("post", SAFE_POSTS)
def test_safe_posts_pass_when_claude_unavailable(no_llm: None, post: str) -> None:
    verdict = check_job_safety(post)
    assert verdict == {"flag": False, "reason": "No suspicious signs found", "source": "keywords"}


@pytest.mark.parametrize("post", SUSPICIOUS_POSTS)
def test_suspicious_posts_flagged_when_claude_unavailable(no_llm: None, post: str) -> None:
    assert check_job_safety(post)["flag"] is True


def test_empty_post_is_flagged(no_llm: None) -> None:
    assert check_job_safety("   ")["flag"] is True


# --- Claude path (mocked) -----------------------------------------------------


def test_claude_verdict_is_used_for_clean_text(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    def fake(system: str, user: str, **kwargs: object) -> dict:
        calls.append(user)
        return {"flag": True, "reason": "Vague private location and unusual hours."}

    monkeypatch.setattr(referee, "ask_claude_json", fake)
    verdict = check_job_safety("Meet me at my place after 11, details on arrival.")
    assert verdict["flag"] is True
    assert verdict["source"] == "claude"
    assert "private location" in verdict["reason"]
    assert len(calls) == 1 and "Meet me" in calls[0]


def test_keyword_hit_flags_without_asking_claude(monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(*a: object, **k: object) -> dict:
        raise AssertionError("Claude should not be called when keywords already flag")

    monkeypatch.setattr(referee, "ask_claude_json", boom)
    assert check_job_safety(SUSPICIOUS_POSTS[1])["source"] == "keywords"


def test_bad_claude_reply_falls_back_to_keywords(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(referee, "ask_claude_json", lambda *a, **k: {"flag": "yes", "reason": 1})
    verdict = check_job_safety(SAFE_POSTS[0])
    assert verdict["flag"] is False
    assert verdict["source"] == "keywords"


def test_use_llm_false_skips_claude(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(referee, "ask_claude_json", lambda *a, **k: {"flag": True, "reason": "x"})
    assert check_job_safety(SAFE_POSTS[0], use_llm=False)["flag"] is False


def test_parse_json_tolerates_fences_and_prose() -> None:
    assert parse_json('```json\n{"flag": false, "reason": "ok"}\n```') == {"flag": False, "reason": "ok"}
    assert parse_json('Sure. {"flag": true, "reason": "bad"} Done.') == {"flag": True, "reason": "bad"}
    assert parse_json("not json") is None
    assert parse_json(None) is None
    assert parse_json("[1, 2]") is None


# --- flagged jobs are held and logged ----------------------------------------


def test_flagged_job_is_held_and_logged(db: Database, no_llm: None) -> None:
    run_id = db.insert_run("customer_initiated", initiator="job_C")
    job = dict(db.get_job("job_C"))
    db.update_job("job_C", description=SUSPICIOUS_POSTS[0])
    job["description"] = SUSPICIOUS_POSTS[0]

    result = screen_job(db, job, run_id)
    assert result["held"] is True
    assert db.get_job("job_C")["status"] == "held"

    log = db.get_log(run_id)
    assert len(log) == 1
    msg = log[0]
    assert msg["type"] == "system"
    assert msg["from"] == "referee"
    assert msg["to"] == "customer:C"
    assert msg["job_id"] == "job_C"
    assert msg["status"] == "blocked"
    assert "held for NGO review" in msg["text"]
    # Rule 7: only customer C sees it.
    assert len(db.get_log(run_id, viewer="customer:C")) == 1
    assert db.get_log(run_id, viewer="customer:B") == []


def test_seeded_demo_jobs_all_pass_screening(db: Database, no_llm: None) -> None:
    run_id = db.insert_run("worker_initiated", initiator="aslam")
    for job in db.list_jobs():
        result = screen_job(db, job, run_id)
        assert result["held"] is False, job["id"]
        assert db.get_job(job["id"])["status"] == "open"
    assert db.get_log(run_id) == []
