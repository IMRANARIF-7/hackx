"""Tests for vision.scope with a fake Claude call (no API)."""

import pytest

from vision.scope import normalise_hardship, normalise_hours, normalise_skill, scope_job, sniff_media_type

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32


def fake(reply):
    def ask(image_bytes, note, media_type):
        ask.calls.append({"note": note, "media_type": media_type, "size": len(image_bytes)})
        return reply
    ask.calls = []
    return ask


def test_sniff_media_type() -> None:
    assert sniff_media_type(PNG) == "image/png"
    assert sniff_media_type(JPEG) == "image/jpeg"
    assert sniff_media_type(b"RIFF\x00\x00\x00\x00WEBPVP8 ") == "image/webp"
    assert sniff_media_type(b"GIF89a") == "image/gif"
    assert sniff_media_type(b"junk") == "image/jpeg"


def test_normalise_hardship_maps_free_text_and_drops_unknown() -> None:
    assert normalise_hardship(["Heavy lifting", "Working at height", "Dust and dirt", "Sunny outdoor", "scary"]) == [
        "heavy", "height", "dirty", "weather"]
    assert normalise_hardship("urgent, night work") == ["urgent", "odd_hours"]
    assert normalise_hardship(["heavy", "heavy", "HEAVY"]) == ["heavy"]
    assert normalise_hardship(None) == [] and normalise_hardship(42) == []


def test_normalise_skill() -> None:
    assert normalise_skill("Skilled electrician") == "skilled"
    assert normalise_skill("plumber") == "skilled"
    assert normalise_skill("Helper / semi-skilled") == "helper"
    assert normalise_skill("general labour") == "unskilled"
    assert normalise_skill("mazdoor") == "unskilled"
    assert normalise_skill("wizard") is None and normalise_skill(None) is None


def test_normalise_hours() -> None:
    assert normalise_hours(1) == 1.0 and normalise_hours("2.5 hours") == 2.5
    assert normalise_hours(0) is None and normalise_hours("lots") is None
    assert normalise_hours(0.1) == 0.5 and normalise_hours(40) == 12.0


def test_scope_job_valid_reply(tmp_path=None) -> None:
    ask = fake({"category": "plumbing", "title": "Fix leaking kitchen tap", "skill": "skilled", "hours": 1,
                "hardship": [], "tools": ["wrench", "teflon tape"], "safety_flags": [],
                "summary": "Replace the washer on a leaking kitchen tap."})
    draft = scope_job(JPEG, "نل ٹپک رہا ہے", ask=ask)
    assert draft["source"] == "claude" and draft["needs_review"] is False
    assert draft["category"] == "plumbing" and draft["skill"] == "skilled" and draft["hours"] == 1
    assert draft["fair_min"] == 580                      # skilled, 1 hr -> 2 hr minimum
    assert draft["explain"]["total"] == 580 and draft["explain"]["hours_paid"] == 2.0
    assert draft["tools"] == ["wrench", "teflon tape"]
    assert draft["note"] == "نل ٹپک رہا ہے"
    assert ask.calls[0]["media_type"] == "image/jpeg" and "نل" in ask.calls[0]["note"]


def test_scope_job_maps_messy_values_so_fair_min_never_raises() -> None:
    ask = fake({"category": "Construction", "title": "Shift bricks to the roof", "skill": "Unskilled labourer",
                "hours": "3 hrs", "hardship": ["Heavy lifting", "Working at Height", "Alien weather"],
                "tools": "gloves", "safety_flags": ["no harness visible: needs safety gear"],
                "summary": "Carry bricks up to the roof."})
    draft = scope_job(PNG, "Roman Urdu: eentain chhat par le jani hain", ask=ask)
    assert draft["skill"] == "unskilled" and draft["hours"] == 3.0
    assert draft["hardship"] == ["heavy", "height", "weather"]
    assert draft["tools"] == ["gloves"]
    assert draft["fair_min"] == 192.31 * 3 * 1.0 * 1.5 // 10 * 10 + 10 or draft["fair_min"] == 870
    assert draft["fair_min"] == 870                      # 865.4 -> 870
    assert draft["safety_flags"] == ["no harness visible: needs safety gear"]


def test_scope_job_unknown_skill_and_hours_marked_for_review() -> None:
    ask = fake({"category": "electrical", "title": "Exposed wiring", "skill": "???", "hours": "unknown",
                "hardship": ["height"], "tools": [], "safety_flags": ["exposed wiring: needs a skilled electrician"],
                "summary": "Live wires hanging from the ceiling."})
    draft = scope_job(JPEG, "", ask=ask)
    assert draft["needs_review"] is True
    assert draft["skill"] == "helper" and draft["hours"] == 2.0
    assert "needs review: skill level unclear" in draft["safety_flags"]
    assert "needs review: hours unclear" in draft["safety_flags"]
    assert draft["safety_flags"][0] == "exposed wiring: needs a skilled electrician"
    assert draft["fair_min"] == 580                      # helper 2h height: 192.31*2*1.25*1.2 = 576.9


def test_scope_job_unusable_reply_falls_back() -> None:
    for reply in (None, "not json", [1, 2]):
        draft = scope_job(JPEG, "paani leak", ask=fake(reply))
        assert draft["source"] == "fallback" and draft["needs_review"] is True
        assert draft["category"] == "other" and draft["skill"] == "helper" and draft["hours"] == 2.0
        assert draft["summary"] == "paani leak"
        assert any(f.startswith("needs review") for f in draft["safety_flags"])
        assert draft["fair_min"] == 490                  # helper 2h: 480.8 -> 490
        assert draft["explain"]["total"] == 490


def test_scope_job_without_image_does_not_call_claude() -> None:
    ask = fake({"category": "plumbing"})
    draft = scope_job(b"", "tap", ask=ask)
    assert ask.calls == [] and draft["source"] == "fallback"
    assert "no photo given" in draft["safety_flags"][0]


def test_unknown_category_is_other_and_reviewed() -> None:
    ask = fake({"category": "magic", "title": "x", "skill": "helper", "hours": 1, "hardship": [], "tools": [],
                "safety_flags": [], "summary": "s"})
    draft = scope_job(JPEG, "", ask=ask)
    assert draft["category"] == "other" and draft["needs_review"] is True
