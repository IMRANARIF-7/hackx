"""Shared Claude wrapper for all agents.

Every call: 20 second timeout, 1 retry (done by the SDK), then ``None`` so
the caller can use its rule-based fallback. The demo must never crash
because the API is slow, down, refusing, or has no key configured.

Usage::

    text = ask_claude(system="...", user="...")          # str | None
    data = ask_claude_json(system="...", user="...")     # dict | None
"""

from __future__ import annotations

import json
import logging
import os
import re
from functools import lru_cache
from typing import Any

import anthropic
from dotenv import load_dotenv

MODEL = "claude-sonnet-5-5"
TIMEOUT_SECONDS = 20.0
MAX_RETRIES = 1
DEFAULT_MAX_TOKENS = 1024

log = logging.getLogger(__name__)

load_dotenv()


@lru_cache(maxsize=1)
def get_client() -> anthropic.Anthropic | None:
    """Return a configured client, or None when no API key is available."""
    if not os.environ.get("ANTHROPIC_API_KEY"):
        log.warning("ANTHROPIC_API_KEY not set; agents will use rule-based fallbacks")
        return None
    return anthropic.Anthropic(timeout=TIMEOUT_SECONDS, max_retries=MAX_RETRIES)


def llm_available() -> bool:
    """True when a Claude client can be built (key present)."""
    return get_client() is not None


def ask_claude(
    system: str,
    user: str,
    max_tokens: int = DEFAULT_MAX_TOKENS,
    effort: str = "low",
) -> str | None:
    """Send one prompt to Claude and return its text, or None on any failure.

    Failures (no key, timeout after the SDK's retry, API error, refusal,
    empty reply) are logged and swallowed so callers fall back to rules.
    """
    client = get_client()
    if client is None:
        return None
    try:
        response = client.messages.create(
            model=MODEL,
            max_tokens=max_tokens,
            system=system,
            output_config={"effort": effort},
            messages=[{"role": "user", "content": user}],
        )
    except anthropic.APITimeoutError:
        log.warning("Claude timed out after %ss and %d retry", TIMEOUT_SECONDS, MAX_RETRIES)
        return None
    except anthropic.RateLimitError:
        log.warning("Claude rate limited")
        return None
    except anthropic.APIStatusError as exc:
        log.warning("Claude API error %s: %s", exc.status_code, exc.message)
        return None
    except anthropic.APIConnectionError as exc:
        log.warning("Claude connection error: %s", exc)
        return None

    if response.stop_reason == "refusal":
        log.warning("Claude refused the request")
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
