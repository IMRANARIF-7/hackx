"""Tests for agents.llm: leak_guard and the run_agent tool loop (offline)."""

from types import SimpleNamespace

import anthropic
import httpx2 as httpx
import pytest

import agents.llm as llm
from agents.llm import InfoTool, default_info_tools, leak_guard, leaks, reset_client, run_agent


@pytest.fixture(autouse=True)
def fresh_client() -> None:
    reset_client()
    yield
    reset_client()


# --- leak_guard ---------------------------------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        "my lowest is Rs 1,500",
        "my lowest is Rs 1500",
        "my lowest is Rs.1500/-",
        "I cannot go under 1500 rupees",
        "PKR 1,500.00 is the floor",
        "1500 is as low as I go",
    ],
)
def test_leak_guard_removes_secret_in_all_forms(text: str) -> None:
    cleaned = leak_guard(text, [1500])
    assert "1500" not in cleaned and "1,500" not in cleaned
    assert "[withheld]" in cleaned
    assert leaks(text, [1500])


def test_leak_guard_example_from_spec() -> None:
    assert leak_guard("my lowest is Rs 1,500", [1500]) == "my lowest is [withheld]"


def test_leak_guard_handles_max_and_lowest_together() -> None:
    cleaned = leak_guard("Customer max is 700 and worker lowest is 613, so 650 works.", [700, 613])
    assert "700" not in cleaned and "613" not in cleaned
    assert "650" in cleaned


def test_leak_guard_leaves_other_numbers_alone() -> None:
    text = "I can do Rs 650 for 2.5 hours starting at 14:00."
    assert leak_guard(text, [700, 613]) == text
    assert not leaks(text, [700, 613])


def test_leak_guard_does_not_match_inside_longer_numbers() -> None:
    text = "Job 1650 pays 16500 total"
    assert leak_guard(text, [650]) == text
    assert leak_guard(text, [1650, 16500]) != text


def test_leak_guard_handles_decimals_and_none() -> None:
    assert "612.5" not in leak_guard("my floor is 612.5 rupees", [612.5])
    text = "nothing secret here"
    assert leak_guard(text, [None, 0, -5]) == text
    assert leak_guard("", [700]) == ""


# --- run_agent: missing key ---------------------------------------------------


def test_run_agent_returns_none_without_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    reset_client()
    result = run_agent("You are a test agent.", {"job": "x"}, default_info_tools())
    assert result is None
    assert llm.llm_available() is False


# --- run_agent: fake client ---------------------------------------------------


def _text(t: str) -> SimpleNamespace:
    return SimpleNamespace(type="text", text=t)


def _tool_use(name: str, inp: dict, _id: str = "tu_1") -> SimpleNamespace:
    return SimpleNamespace(type="tool_use", name=name, input=inp, id=_id)


def _response(stop_reason: str, *content: SimpleNamespace) -> SimpleNamespace:
    return SimpleNamespace(stop_reason=stop_reason, content=list(content))


class FakeMessages:
    def __init__(self, responses: list) -> None:
        self.responses = list(responses)
        self.calls: list[dict] = []

    def create(self, **kwargs: object) -> SimpleNamespace:
        self.calls.append(kwargs)
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def _install_fake(monkeypatch: pytest.MonkeyPatch, responses: list) -> FakeMessages:
    fake = FakeMessages(responses)
    monkeypatch.setattr(llm, "get_client", lambda: SimpleNamespace(messages=fake))
    return fake


def test_run_agent_calls_info_tool_then_respond(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = _install_fake(monkeypatch, [
        _response("tool_use", _text("Let me check fair pay."),
                  _tool_use("fair_min", {"hours": 2.5, "skill": "helper", "hardship": [],
                                         "travel_km": 3.1, "own_equipment": False})),
        _response("tool_use", _tool_use("respond", {
            "type": "offer", "price": 680, "job_id": "job_B",
            "text": "Aslam can help from 14:00 for Rs 680.", "reasons": ["above fair min"]})),
    ])
    result = run_agent("system", {"job_id": "job_B"}, default_info_tools())
    assert result == {"type": "offer", "price": 680.0, "job_id": "job_B",
                      "text": "Aslam can help from 14:00 for Rs 680.", "reasons": ["above fair min"],
                      "standby_job_id": None}

    assert len(fake.calls) == 2
    first = fake.calls[0]
    assert first["model"] == "claude-sonnet-5-5"
    assert [t["name"] for t in first["tools"]] == ["fair_min", "distance_km", "respond"]
    assert all(t["strict"] is True for t in first["tools"])
    assert "tool_choice" not in first  # forced tool_choice is rejected on this model

    # The fair_min result (610) was fed back as a tool_result.
    second_messages = fake.calls[1]["messages"]
    tool_result = second_messages[-1]["content"][0]
    assert tool_result["type"] == "tool_result"
    assert tool_result["tool_use_id"] == "tu_1"
    assert tool_result["content"] == "610"
    assert tool_result["is_error"] is False


def test_run_agent_reports_unknown_tool_and_tool_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = _install_fake(monkeypatch, [
        _response("tool_use",
                  _tool_use("nonexistent", {}, "tu_a"),
                  _tool_use("fair_min", {"hours": 2, "skill": "wizard", "hardship": [],
                                         "travel_km": 0, "own_equipment": False}, "tu_b")),
        _response("tool_use", _tool_use("respond", {
            "type": "decline", "price": None, "job_id": None, "text": "No.", "reasons": []})),
    ])
    result = run_agent("system", {}, default_info_tools())
    assert result["type"] == "decline" and result["price"] is None
    results = fake.calls[1]["messages"][-1]["content"]
    assert [r["is_error"] for r in results] == [True, True]
    assert "unknown tool" in results[0]["content"]
    assert "unknown skill" in results[1]["content"]


def test_run_agent_reprompts_once_on_plain_text(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = _install_fake(monkeypatch, [
        _response("end_turn", _text("I think 650 is fair.")),
        _response("tool_use", _tool_use("respond", {
            "type": "counter", "price": 650, "job_id": "job_B", "text": "650?", "reasons": ["mid"]})),
    ])
    result = run_agent("system", {}, [])
    assert result["type"] == "counter" and result["price"] == 650
    assert "MUST finish by calling" in fake.calls[1]["messages"][-1]["content"]


def test_run_agent_gives_up_after_second_plain_text(monkeypatch: pytest.MonkeyPatch) -> None:
    _install_fake(monkeypatch, [
        _response("end_turn", _text("650.")),
        _response("end_turn", _text("Still 650.")),
    ])
    assert run_agent("system", {}, []) is None


@pytest.mark.parametrize("stop_reason", ["refusal", "max_tokens", "schema_enforcement_failed"])
def test_run_agent_returns_none_on_early_stop(monkeypatch: pytest.MonkeyPatch, stop_reason: str) -> None:
    _install_fake(monkeypatch, [_response(stop_reason, _text("..."))])
    assert run_agent("system", {}, []) is None


def test_run_agent_returns_none_on_timeout_and_api_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    request = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
    _install_fake(monkeypatch, [anthropic.APITimeoutError(request=request)])
    assert run_agent("system", {}, []) is None

    _install_fake(monkeypatch, [anthropic.APIConnectionError(request=request)])
    assert run_agent("system", {}, []) is None

    _install_fake(monkeypatch, [RuntimeError("boom")])
    assert run_agent("system", {}, []) is None


def test_run_agent_rejects_invalid_respond_input(monkeypatch: pytest.MonkeyPatch) -> None:
    _install_fake(monkeypatch, [
        _response("tool_use", _tool_use("respond", {"type": "shout", "price": "a lot",
                                                    "job_id": None, "text": "", "reasons": []})),
    ])
    assert run_agent("system", {}, []) is None


def test_run_agent_stops_after_max_turns(monkeypatch: pytest.MonkeyPatch) -> None:
    loop = _response("tool_use", _tool_use("distance_km", {"lat1": 0, "lon1": 0, "lat2": 0, "lon2": 0}))
    fake = _install_fake(monkeypatch, [loop] * 10)
    assert run_agent("system", {}, default_info_tools(), max_turns=3) is None
    assert len(fake.calls) == 3


def test_info_tool_definition_is_strict() -> None:
    tool = InfoTool("t", "desc", {"type": "object", "properties": {"a": {"type": "number"}}}, lambda a: a)
    d = tool.definition()
    assert d["strict"] is True
    assert d["input_schema"]["additionalProperties"] is False
    assert d["input_schema"]["required"] == ["a"]
