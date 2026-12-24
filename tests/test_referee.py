"""Tests for agents.referee against the seeded demo scenarios."""

import pytest

from agents.referee import (
    SlotClash,
    check_offer,
    confirm_slot,
    deal_zone,
    gap_advice,
    is_locked,
    job_fair_min,
    lock_slot,
    overlaps,
    settle,
    unlock_slot,
)
from backend.db import Database
from backend.seed import demo_dates, reset


@pytest.fixture()
def db() -> Database:
    database = Database(":memory:")
    reset(database)
    yield database
    database.close()


@pytest.fixture()
def aslam(db: Database) -> dict:
    return db.get_worker("aslam")


# --- scenario 1: fair minimum -----------------------------------------------


def test_customer_a_is_blocked_with_exact_reason(db: Database, aslam: dict) -> None:
    job_a = db.get_job("job_A")
    result = check_offer(400, job_a, aslam, db)
    assert result["status"] == "blocked"
    assert result["reason"] == "Rs 400 is below the fair minimum Rs 610"
    assert result["fair_min"] == 610
    # Even A's max cannot pass.
    assert check_offer(450, job_a, aslam, db)["status"] == "blocked"


def test_customer_b_passes(db: Database, aslam: dict) -> None:
    job_b = db.get_job("job_B")
    result = check_offer(650, job_b, aslam, db)
    assert result["status"] == "passed"
    assert result["fair_min"] == 610


def test_customer_c_fair_min_is_700(db: Database, aslam: dict) -> None:
    # unskilled, 3 hrs, heavy, 4.2 km from Township -> no travel allowance
    assert job_fair_min(db.get_job("job_C"), aslam) == 700


# --- deal zone and settle ---------------------------------------------------


def test_customer_c_deal_zone(db: Database, aslam: dict) -> None:
    # lowest = max(245 * 3 = 735, fair_min 700) = 735; max 750
    assert deal_zone(aslam, db.get_job("job_C")) == (735, 750)


def test_customer_b_deal_zone(db: Database, aslam: dict) -> None:
    # lowest = max(245 * 2.5 = 612.5 -> 613, 610) = 613; max 700
    assert deal_zone(aslam, db.get_job("job_B")) == (613, 700)


def test_customer_a_has_no_deal_zone(db: Database, aslam: dict) -> None:
    assert deal_zone(aslam, db.get_job("job_A")) is None


def test_settle_middle_rounded_up() -> None:
    assert settle(735, 750) == 750
    assert settle(613, 700) == 660   # 656.5 -> 660
    assert settle(600, 600) == 600


# --- gap advice ---------------------------------------------------------------


def test_gap_advice_for_customer_a(db: Database, aslam: dict) -> None:
    # lowest = max(245 * 2.5 -> 613, fair_min 610) = 613; max 450 -> gap 163
    advice = gap_advice(aslam, db.get_job("job_A"))
    assert advice.startswith("Raise max by Rs 163")
    assert "fair minimum is Rs 610" in advice
    assert "lowers his rate" not in advice   # a rate cut cannot reach 450


def test_gap_advice_offers_rate_cut_when_above_fair_min(db: Database, aslam: dict) -> None:
    job = dict(db.get_job("job_C"))   # fair_min 700, Aslam's lowest 735
    job["max_fee"] = 720              # gap 15; dropping Rs 5/hr reaches 720 >= 700
    advice = gap_advice(aslam, job)
    assert advice.startswith("Raise max by Rs 15")
    assert "fair minimum" not in advice
    assert "lowers his rate by Rs 5/hr" in advice


def test_gap_advice_suggests_cheaper_skill_level(db: Database) -> None:
    bilal = db.get_worker("bilal")  # skilled, lowest 320/hr
    job = dict(db.get_job("job_C"))  # unskilled brick shifting, max 750
    job.update({"lat": bilal["lat"], "lon": bilal["lon"]})  # no travel allowance
    # lowest = max(320 * 3 = 960, 700) = 960 > 750 -> gap 210
    advice = gap_advice(bilal, job)
    assert "Raise max by Rs 210" in advice
    assert "choose a unskilled-level worker" in advice


def test_gap_advice_empty_when_zone_exists(db: Database, aslam: dict) -> None:
    assert gap_advice(aslam, db.get_job("job_B")) == ""


# --- scenario 2 ---------------------------------------------------------------


def test_scenario_2_zones(db: Database) -> None:
    job_d = db.get_job("job_D")
    bilal, kamran, javed = (db.get_worker(w) for w in ("bilal", "kamran", "javed"))
    assert job_fair_min(job_d, bilal) == 580           # 3 km, no travel allowance
    assert deal_zone(bilal, job_d) == (580, 700)
    assert job_fair_min(job_d, kamran) == 680          # 9 km -> +100 travel
    assert deal_zone(kamran, job_d) == (680, 700)
    assert check_offer(600, job_d, bilal, db)["status"] == "passed"
    assert check_offer(600, job_d, kamran, db)["status"] == "blocked"
    # Javed is 22 km away: fair_min 680, but he is filtered out by skill anyway.
    assert job_fair_min(job_d, javed) == 680


# --- won't do -----------------------------------------------------------------


def test_wont_do_is_blocked(db: Database, aslam: dict) -> None:
    job = dict(db.get_job("job_C"))
    job["job_type"] = "sewer_cleaning"
    result = check_offer(750, job, aslam, db)
    assert result["status"] == "blocked"
    assert "sewer_cleaning" in result["reason"]


# --- slot locks ---------------------------------------------------------------


def test_overlaps() -> None:
    assert overlaps("14:00", "16:30", "15:00", "17:00")
    assert overlaps("14:00", "16:30", "13:00", "14:01")
    assert not overlaps("12:00", "14:00", "14:00", "16:00")   # touching ends
    assert not overlaps("09:00", "11:00", "12:00", "14:00")


def test_confirmed_slot_clashes(db: Database, aslam: dict) -> None:
    today, _ = demo_dates()
    assert is_locked(db, "aslam", today, "10:00", "12:00")    # garden 09:00-11:00
    assert not is_locked(db, "aslam", today, "14:00", "16:30")
    job = dict(db.get_job("job_B"))
    job.update({"start_time": "13:00", "end_time": "15:30"})
    result = check_offer(650, job, aslam, db)
    assert result["status"] == "blocked"
    assert "clashes" in result["reason"] and "confirmed" in result["reason"]


def test_locking_a_slot_makes_second_deal_fail(db: Database, aslam: dict) -> None:
    today, _ = demo_dates()
    job_b, job_c = db.get_job("job_B"), db.get_job("job_C")
    assert check_offer(650, job_b, aslam, db)["status"] == "passed"
    assert check_offer(750, job_c, aslam, db)["status"] == "passed"

    slot_id = lock_slot(db, "aslam", today, "14:00", "16:30", deal_id="deal_B",
                        title="Painting helper", job_id="job_B", price=650)
    assert slot_id
    assert is_locked(db, "aslam", today, "14:00", "17:00")

    # The competing deal for the same time is now blocked ...
    result = check_offer(750, job_c, aslam, db)
    assert result["status"] == "blocked"
    assert "locked" in result["reason"]
    # ... and cannot be locked either.
    with pytest.raises(SlotClash):
        lock_slot(db, "aslam", today, "14:00", "17:00", deal_id="deal_C")

    # A later slot is still free.
    assert not is_locked(db, "aslam", today, "16:30", "18:00")
    lock_slot(db, "aslam", today, "16:30", "18:00", deal_id="deal_X")


def test_unlock_and_confirm(db: Database) -> None:
    today, _ = demo_dates()
    lock_slot(db, "aslam", today, "14:00", "16:30", deal_id="deal_B")
    assert unlock_slot(db, "deal_B") == 1
    assert not is_locked(db, "aslam", today, "14:00", "16:30")

    lock_slot(db, "aslam", today, "14:00", "16:30", deal_id="deal_B", price=650)
    assert confirm_slot(db, "deal_B") == 1
    slots = [s for s in db.worker_schedule("aslam", today) if s["deal_id"] == "deal_B"]
    assert slots[0]["status"] == "confirmed"
    assert db.worker_confirmed_total("aslam", today) == 1750
    assert unlock_slot(db, "deal_B") == 0   # confirmed slots are not unlocked
