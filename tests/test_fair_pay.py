"""Tests for backend.fair_pay."""

import pytest

from backend.fair_pay import (
    HARDSHIP_CAP,
    explain,
    fair_min,
    hardship_uplift,
    round_up_to_10,
    worker_job_range,
)


# --- the four check values from docs/rules.md ---------------------------------


def test_helper_two_and_half_hours() -> None:
    assert fair_min(2.5, "helper") == 610


def test_unskilled_three_hours_heavy() -> None:
    assert fair_min(3, "unskilled", ["heavy"]) == 700


def test_skilled_one_hour() -> None:
    assert fair_min(1, "skilled") == 580


def test_skilled_one_hour_with_travel() -> None:
    assert fair_min(1, "skilled", travel_km=9) == 680


# --- hardship cap -----------------------------------------------------------


def test_hardship_capped_at_fifty_percent() -> None:
    # heavy + dirty + height + odd_hours = 0.75 raw, capped to 0.50
    assert hardship_uplift(["heavy", "dirty", "height", "odd_hours"]) == HARDSHIP_CAP
    capped = fair_min(2, "unskilled", ["heavy", "dirty", "height", "odd_hours"])
    exactly_half = fair_min(2, "unskilled", ["heavy", "dirty", "weather"])  # 0.50
    assert capped == exactly_half == 580  # 192.31 * 2 * 1.5 = 576.93


def test_hardship_below_cap_is_not_capped() -> None:
    assert hardship_uplift(["heavy", "weather"]) == pytest.approx(0.30)


def test_duplicate_hardship_counts_once() -> None:
    assert hardship_uplift(["heavy", "heavy"]) == pytest.approx(0.20)


def test_unknown_hardship_raises() -> None:
    with pytest.raises(ValueError):
        fair_min(2, "helper", ["scary"])


# --- two-hour minimum --------------------------------------------------------


def test_two_hour_minimum_applies_to_short_jobs() -> None:
    assert fair_min(0.5, "unskilled") == fair_min(1, "unskilled") == fair_min(2, "unskilled")
    assert fair_min(2, "unskilled") == 390  # 192.31 * 2 = 384.62


def test_longer_jobs_scale_with_hours() -> None:
    assert fair_min(4, "unskilled") > fair_min(2, "unskilled")


def test_non_positive_hours_raise() -> None:
    with pytest.raises(ValueError):
        fair_min(0, "helper")


# --- allowances --------------------------------------------------------------


def test_travel_allowance_only_above_five_km() -> None:
    assert fair_min(2, "unskilled", travel_km=5) == 390
    assert fair_min(2, "unskilled", travel_km=5.1) == 490


def test_equipment_allowance() -> None:
    assert fair_min(2, "unskilled", own_equipment=True) == 490
    assert fair_min(2, "unskilled", travel_km=9, own_equipment=True) == 590


# --- rounding ----------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "expected"),
    [(600.97, 610), (610.0, 610), (601, 610), (0.1, 10), (576.93, 580)],
)
def test_round_up_to_10(value: float, expected: int) -> None:
    assert round_up_to_10(value) == expected


# --- worker price range ------------------------------------------------------


def test_worker_lowest_never_below_fair_min() -> None:
    floor = fair_min(2.5, "helper")  # 610
    # A worker willing to go very low is still lifted to the fair floor.
    ask, lowest = worker_job_range(ask_per_hour=280, lowest_per_hour=100, hours=2.5, fair_min_value=floor)
    assert ask == 700
    assert lowest == floor


def test_worker_lowest_uses_own_rate_when_above_fair_min() -> None:
    floor = fair_min(2.5, "helper")  # 610
    ask, lowest = worker_job_range(280, 245, 2.5, floor)
    assert ask == 700
    assert lowest == 613  # ceil(245 * 2.5 = 612.5)
    assert lowest >= floor


@pytest.mark.parametrize("lowest_per_hour", [0, 50, 200, 245, 400])
def test_worker_lowest_is_always_at_least_fair_min(lowest_per_hour: float) -> None:
    floor = fair_min(1, "skilled", travel_km=9)  # 680
    _, lowest = worker_job_range(450, lowest_per_hour, 1, floor)
    assert lowest >= floor


# --- explain -----------------------------------------------------------------


def test_explain_total_matches_fair_min() -> None:
    kwargs = dict(hours=1, skill="skilled", hardship=["urgent"], travel_km=9, own_equipment=True)
    breakdown = explain(**kwargs)
    assert breakdown["total"] == fair_min(**kwargs)
    assert breakdown["hours_paid"] == 2.0
    assert breakdown["skill_factor"] == 1.5
    assert breakdown["hardship_pct"] == 10
    assert breakdown["allowances"] == {"travel": 100, "equipment": 100}


def test_explain_scenario_one_customer_a() -> None:
    breakdown = explain(2.5, "helper")
    assert breakdown["total"] == 610
    assert breakdown["hardship"] == []
    assert breakdown["allowances"] == {}


def test_unknown_skill_raises() -> None:
    with pytest.raises(ValueError):
        fair_min(2, "master")
