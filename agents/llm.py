"""Shared Claude wrapper for all agents.

Every call: 20 second timeout, 1 retry (done by the SDK), then ``None`` so
the caller can use its rule-based fallback. The demo must never crash
because the API is slow, down, refusing, or has no key configured.

Three entry points:

- ``ask_claude`` / ``ask_claude_json``: one prompt, one text or JSON reply.
- ``run_agent``: a tool-use loop where the agent may call info tools
  (fair_min, distance_km, ...) and must finish by calling ``respond``.
- ``leak_guard``: strips an owner's secret prices from any outgoing text
  (rule 3: agents never reveal their owner's lowest or max).
"""

from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any, Callable, Iterable

import anthropic
from dotenv import load_dotenv

MODEL = "claude-sonnet-5-5"
TIMEOUT_SECONDS = 20.0
MAX_RETRIES = 1
DEFAULT_MAX_TOKENS = 1024
MAX_AGENT_TURNS = 6

MESSAGE_TYPES = ["work_request", "job_request", "offer", "counter", "accept", "decline", "decision", "ask_human"]

log = logging.getLogger(__name__)

load_dotenv()


# --- client -------------------------------------------------------------------


@lru_cache(maxsize=1)
def get_client() -> anthropic.Anthropic | None:
    """Return a configured client, or None when no API key is available."""
    if not os.environ.get("ANTHROPIC_API_KEY"):
        log.warning("ANTHROPIC_API_KEY not set; agents will use rule-based fallbacks")
        return None
    return anthropic.Anthropic(timeout=TIMEOUT_SECONDS, max_retries=MAX_RETRIES)


def reset_client() -> None:
    """Forget the cached client (used after the environment changes, e.g. in tests)."""
    get_client.cache_clear()


def llm_available() -> bool:
    """True when a Claude client can be built (key present)."""
    return get_client() is not None


def _api_call(fn: Callable[[], Any], what: str) -> Any | None:
    """Run one SDK call, turning every expected failure into None."""
    try:
        return fn()
    except anthropic.APITimeoutError:
        log.warning("%s: Claude timed out after %ss and %d retry", what, TIMEOUT_SECONDS, MAX_RETRIES)
    except anthropic.RateLimitError:
        log.warning("%s: Claude rate limited", what)
    except anthropic.APIStatusError as exc:
        log.warning("%s: Claude API error %s: %s", what, exc.status_code, exc.message)
    except anthropic.APIConnectionError as exc:
        log.warning("%s: Claude connection error: %s", what, exc)
    except Exception as exc:  # noqa: BLE001 - the demo must never crash on an LLM call
        log.exception("%s: unexpected error calling Claude: %s", what, exc)
    return None


# --- single prompt ------------------------------------------------------------


def ask_claude(
    system: str,
    user: str,
    max_tokens: int = DEFAULT_MAX_TOKENS,
    effort: str = "low",
) -> str | None:
    """Send one prompt to Claude and return its text, or None on any failure."""
    client = get_client()
    if client is None:
        return None
    response = _api_call(
        lambda: client.messages.create(
            model=MODEL,
            max_tokens=max_tokens,
            system=system,
            output_config={"effort": effort},
            messages=[{"role": "user", "content": user}],
        ),
        "ask_claude",
    )
    if response is None:
        return None
    if response.stop_reason == "refusal":
        log.warning("ask_claude: Claude refused the request")
        return None
    text = "".join(block.text for block in response.content if block.type == "text").strip()
    return text or None


_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE | re.MULTILINE)


def parse_json(text: str | None) -> dict[str, Any] | None:
    """Parse a JSON object from model text, tolerating code fences and prose."""
    if not text:
        return None
    cleaned = _FENCE.sub("", text).strip()
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError:
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if start == -1 or end <= start:
            return None
        try:
            data = json.loads(cleaned[start:end + 1])
        except json.JSONDecodeError:
            return None
    return data if isinstance(data, dict) else None


def ask_claude_json(
    system: str,
    user: str,
    max_tokens: int = DEFAULT_MAX_TOKENS,
    effort: str = "low",
) -> dict[str, Any] | None:
    """Like ``ask_claude`` but parses the reply as a JSON object."""
    return parse_json(ask_claude(system, user, max_tokens=max_tokens, effort=effort))


# --- tool-use agent loop ------------------------------------------------------


@dataclass
class InfoTool:
    """A read-only tool the agent may call for facts (never for decisions)."""

    name: str
    description: str
    input_schema: dict[str, Any]
    fn: Callable[..., Any]

    def definition(self) -> dict[str, Any]:
        """Tool definition for the Messages API (strict so inputs match the schema)."""
        schema = {**self.input_schema, "additionalProperties": False}
        schema.setdefault("required", list(schema.get("properties", {}).keys()))
        return {"name": self.name, "description": self.description,
                "input_schema": schema, "strict": True}


RESPOND_TOOL: dict[str, Any] = {
    "name": "respond",
    "description": (
        "Finish your turn with your decision. Call this exactly once, after any "
        "info tools you need. The text is shown to the other side's agent and "
        "later to a human, so keep it short and polite and never state your "
        "owner's lowest or maximum price."
    ),
    "strict": True,
    "input_schema": {
        "type": "object",
        "properties": {
            "type": {"type": "string", "enum": MESSAGE_TYPES,
                     "description": "What kind of message this is."},
            "price": {"type": ["number", "null"],
                      "description": "Total price in rupees for the whole job, or null if none."},
            "job_id": {"type": ["string", "null"],
                       "description": "The job this message is about, or null."},
            "text": {"type": "string",
                     "description": "One or two sentences to the other agent, in plain English."},
            "reasons": {"type": "array", "items": {"type": "string"},
                        "description": "Short private reasons for this decision (for the log)."},
            "standby_job_id": {"type": ["string", "null"],
                               "description": "For a decision only: the second-best option's id, else null."},
        },
        "required": ["type", "price", "job_id", "text", "reasons", "standby_job_id"],
        "additionalProperties": False,
    },
}

FINISH_INSTRUCTION = (
    "Use the info tools if you need facts, then you MUST finish by calling the "
    "`respond` tool exactly once. Do not answer in plain text."
)


def default_info_tools() -> list[InfoTool]:
    """fair_min and distance_km as read-only tools for agents."""
    from backend.fair_pay import fair_min
    from backend.matching import haversine_km

    return [
        InfoTool(
            name="fair_min",
            description="Minimum fair price in rupees for a job (platform rule, not negotiable).",
            input_schema={
                "type": "object",
                "properties": {
                    "hours": {"type": "number"},
                    "skill": {"type": "string", "enum": ["unskilled", "helper", "skilled"]},
                    "hardship": {"type": "array", "items": {
                        "type": "string",
                        "enum": ["heavy", "dirty", "height", "weather", "odd_hours", "urgent"]}},
                    "travel_km": {"type": "number"},
                    "own_equipment": {"type": "boolean"},
                },
            },
            fn=lambda hours, skill, hardship, travel_km, own_equipment: fair_min(
                hours, skill, hardship, travel_km, own_equipment),
        ),
        InfoTool(
            name="distance_km",
            description="Straight-line distance in km between two points (lat/lon).",
            input_schema={
                "type": "object",
                "properties": {
                    "lat1": {"type": "number"}, "lon1": {"type": "number"},
                    "lat2": {"type": "number"}, "lon2": {"type": "number"},
                },
            },
            fn=lambda lat1, lon1, lat2, lon2: round(haversine_km(lat1, lon1, lat2, lon2), 1),
        ),
    ]


def _run_info_tool(tool: InfoTool, args: dict[str, Any]) -> tuple[str, bool]:
    """Call an info tool; returns (result text, is_error)."""
    try:
        return json.dumps(tool.fn(**args), default=str), False
    except Exception as exc:  # noqa: BLE001 - report tool errors back to the model
        return f"error: {exc}", True


def _validate_response(data: Any) -> dict[str, Any] | None:
    """Coerce a respond-tool input to the expected shape, or None if unusable."""
    if not isinstance(data, dict) or data.get("type") not in MESSAGE_TYPES:
        return None
    price = data.get("price")
    if price is not None:
        try:
            price = float(price)
        except (TypeError, ValueError):
            return None
    reasons = data.get("reasons") or []
    return {
        "type": data["type"],
        "price": price,
        "job_id": data.get("job_id") or None,
        "text": str(data.get("text") or "").strip(),
        "reasons": [str(r) for r in reasons if str(r).strip()],
        "standby_job_id": data.get("standby_job_id") or None,
    }


def run_agent(
    system_prompt: str,
    context: dict[str, Any],
    info_tools: Iterable[InfoTool] = (),
    max_turns: int = MAX_AGENT_TURNS,
) -> dict[str, Any] | None:
    """Run a Claude tool-use loop and return the ``respond`` tool's input.

    The agent sees ``context`` as JSON, may call ``info_tools`` for facts,
    and must end by calling ``respond`` ({type, price, job_id, text,
    reasons}). Returns None on any failure (no key, timeout after the SDK's
    retry, API error, refusal, no respond call within ``max_turns``) so the
    caller can fall back to rules. Never raises.
    """
    client = get_client()
    if client is None:
        return None

    tools_by_name = {t.name: t for t in info_tools}
    tool_defs = [t.definition() for t in tools_by_name.values()] + [RESPOND_TOOL]
    messages: list[dict[str, Any]] = [{
        "role": "user",
        "content": f"Context:\n{json.dumps(context, indent=2, default=str)}\n\n{FINISH_INSTRUCTION}",
    }]
    reprompted = False

    for _ in range(max_turns):
        response = _api_call(
            lambda: client.messages.create(
                model=MODEL,
                max_tokens=DEFAULT_MAX_TOKENS,
                system=system_prompt,
                output_config={"effort": "low"},
                tools=tool_defs,
                messages=messages,
            ),
            "run_agent",
        )
        if response is None:
            return None

        if response.stop_reason == "end_turn":
            # Plain-text answer: ask once more for the respond tool, then give up.
            if reprompted:
                log.warning("run_agent: agent ended without calling respond")
                return None
            reprompted = True
            messages.append({"role": "assistant", "content": response.content})
            messages.append({"role": "user", "content": FINISH_INSTRUCTION})
            continue

        if response.stop_reason != "tool_use":
            log.warning("run_agent: stopped early with %s", response.stop_reason)
            return None

        tool_uses = [b for b in response.content if b.type == "tool_use"]
        for block in tool_uses:
            if block.name == "respond":
                result = _validate_response(block.input)
                if result is None:
                    log.warning("run_agent: respond input did not validate: %r", block.input)
                return result

        messages.append({"role": "assistant", "content": response.content})
        results = []
        for block in tool_uses:
            tool = tools_by_name.get(block.name)
            if tool is None:
                content, is_error = f"error: unknown tool {block.name}", True
            else:
                content, is_error = _run_info_tool(tool, dict(block.input))
            results.append({"type": "tool_result", "tool_use_id": block.id,
                            "content": content, "is_error": is_error})
        messages.append({"role": "user", "content": results})

    log.warning("run_agent: no respond call within %d turns", max_turns)
    return None


# --- leak guard ---------------------------------------------------------------

WITHHELD = "[withheld]"

_CURRENCY_PREFIX = r"(?:(?:rs\.?|pkr|rupees?|₨)\s*)?"
_CURRENCY_SUFFIX = r"(?:\s*/-)?(?:\s*(?:rupees?|rs\.?|pkr))?"


def _number_forms(value: float) -> list[str]:
    """Regex alternatives for a number: plain, with commas, with/without .0."""
    forms: set[str] = set()
    if float(value).is_integer():
        n = int(value)
        forms.update({str(n), f"{n:,}", f"{n}.0", f"{n:,}.0", f"{n}.00", f"{n:,}.00"})
    else:
        forms.update({repr(float(value)), f"{value:,}", f"{value:.2f}", f"{value:,.2f}"})
    return sorted((re.escape(f) for f in forms), key=len, reverse=True)


def _secret_pattern(value: float) -> re.Pattern[str]:
    alternatives = "|".join(_number_forms(value))
    return re.compile(
        rf"(?<![\d.,])" + _CURRENCY_PREFIX + rf"(?:{alternatives})" + _CURRENCY_SUFFIX + r"(?![\d,]*\d)",
        re.IGNORECASE,
    )


def leak_guard(text: str, secret_numbers: Iterable[float | int | None]) -> str:
    """Remove any owner secret (lowest/max price) from outgoing text.

    Matches the number plain, with commas, with a currency prefix or suffix
    ("Rs 1,500", "1500 rupees", "Rs.1500/-"), and replaces the whole
    amount with ``[withheld]``. Other numbers are left alone.
    """
    if not text:
        return text
    cleaned = text
    for value in secret_numbers:
        if value is None or float(value) <= 0:
            continue
        cleaned = _secret_pattern(float(value)).sub(WITHHELD, cleaned)
    return re.sub(r"\s{2,}", " ", cleaned).strip() if cleaned != text else text


def leaks(text: str, secret_numbers: Iterable[float | int | None]) -> bool:
    """True when the text still contains any of the secret numbers."""
    return leak_guard(text, secret_numbers) != text
