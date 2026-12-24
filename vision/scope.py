"""Photo to job draft.

``scope_job(image_bytes, note)`` sends a photo and the customer's note
(English, Urdu, Punjabi or Roman Urdu) to Claude and returns a job draft:
category, title, skill, estimated hours, hardship, tools, safety flags and a
one-line summary, plus ``fair_min`` and the ``explain`` breakdown from
``backend.fair_pay``. Claude's free-text skill and hardship words are mapped
to the exact values fair_pay accepts, and anything that does not map is
dropped, so ``fair_min`` never raises. If Claude is unavailable or returns
something unusable, a safe default marked "needs review" comes back.
"""

from __future__ import annotations

import base64
import logging
import re
from typing import Any, Callable

from agents.llm import MODEL, _api_call, get_client, parse_json
from backend.fair_pay import HARDSHIP_WEIGHTS, SKILL_FACTORS, explain, fair_min

log = logging.getLogger(__name__)

CATEGORIES = ["plumbing", "electrical", "painting", "cleaning", "gardening", "loading",
              "construction", "carpentry", "cooking", "other"]

HARDSHIP_ALIASES: dict[str, tuple[str, ...]] = {
    "heavy": ("heavy", "lifting", "lift", "carry", "shift", "brick", "cement", "bags", "bhari", "wazan"),
    "dirty": ("dirty", "dirt", "sewer", "sewage", "garbage", "trash", "mess", "dust", "mud", "gandagi", "ganda"),
    "height": ("height", "high", "ladder", "roof", "climb", "scaffold", "ceiling", "oonchai", "chhat"),
    "weather": ("weather", "sun", "heat", "hot", "rain", "outdoor", "outside", "garmi", "dhoop", "barish"),
    "odd_hours": ("odd_hours", "odd hours", "night", "late", "early morning", "raat"),
    "urgent": ("urgent", "emergency", "asap", "immediately", "today", "jaldi", "foran"),
}

# Order matters: "unskilled" and "semi-skilled" both contain "skilled".
SKILL_ALIASES: dict[str, tuple[str, ...]] = {
    "unskilled": ("unskilled", "labour", "labor", "basic", "none", "general", "mazdoor", "simple", "no skill"),
    "helper": ("helper", "semi", "assistant", "apprentice", "madadgar", "chota", "intermediate"),
    "skilled": ("skilled", "expert", "professional", "electrician", "plumber", "mason", "carpenter",
                "painter", "technician", "ustad", "mistri", "karigar", "specialist"),
}

DEFAULT_HOURS = 2.0

SYSTEM_PROMPT = """You help a non-profit in Lahore turn a customer's photo and note into a small job post
for a daily-wage worker. The note may be in English, Urdu, Punjabi or Roman Urdu; read it in any of these.
Look at the photo and the note and reply with ONLY a JSON object with these keys:
{
  "category": one of %s,
  "title": short job title in English (max 8 words),
  "skill": "unskilled" | "helper" | "skilled",
  "hours": estimated hours of work as a number (0.5 to 8),
  "hardship": a list from ["heavy", "dirty", "height", "weather", "odd_hours", "urgent"] (may be empty),
  "tools": list of tools the worker would need,
  "safety_flags": list of safety concerns, e.g. "exposed wiring: needs a skilled electrician" (may be empty),
  "summary": one plain sentence describing the job for the worker
}
Be realistic about hours; a leaking tap is about 1 hour, repainting a room about 6. If the photo shows live
electricity, gas, deep water, structural damage or working at height, add a safety flag and set skill to
"skilled". If you cannot tell what the job is, say so in the summary and use category "other".""" % CATEGORIES


# --- helpers ---------------------------------------------------------------------


def sniff_media_type(image_bytes: bytes) -> str:
    """Guess the image MIME type from magic bytes (default JPEG)."""
    if image_bytes[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if image_bytes[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if image_bytes[:4] == b"RIFF" and image_bytes[8:12] == b"WEBP":
        return "image/webp"
    if image_bytes[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    return "image/jpeg"


def _match_alias(value: str, aliases: dict[str, tuple[str, ...]]) -> str | None:
    text = re.sub(r"[_\-]", " ", str(value).lower()).strip()
    if text in aliases:
        return text
    for key, words in aliases.items():
        if any(w in text for w in words):
            return key
    return None


def normalise_hardship(values: Any) -> list[str]:
    """Map free-text hardship words to fair_pay's tags; drop anything unknown."""
    if isinstance(values, str):
        values = re.split(r"[,;/]", values)
    if not isinstance(values, (list, tuple, set)):
        return []
    out: list[str] = []
    for v in values:
        key = _match_alias(str(v), HARDSHIP_ALIASES)
        if key in HARDSHIP_WEIGHTS and key not in out:
            out.append(key)
    return out


def normalise_skill(value: Any) -> str | None:
    """Map a free-text skill level to unskilled/helper/skilled, or None."""
    if value is None:
        return None
    key = _match_alias(str(value), SKILL_ALIASES)
    return key if key in SKILL_FACTORS else None


def normalise_hours(value: Any) -> float | None:
    """Coerce hours to a float within 0.5..12, or None."""
    try:
        hours = float(str(value).split()[0]) if value is not None else None
    except (TypeError, ValueError):
        return None
    if hours is None or hours <= 0:
        return None
    return min(max(hours, 0.5), 12.0)


def _str_list(values: Any) -> list[str]:
    if isinstance(values, str):
        values = [values]
    if not isinstance(values, (list, tuple)):
        return []
    return [str(v).strip() for v in values if str(v).strip()][:10]


# --- Claude call -------------------------------------------------------------------


def ask_vision(image_bytes: bytes, note: str, media_type: str) -> dict[str, Any] | None:
    """Send the photo and note to Claude; return the parsed JSON or None."""
    client = get_client()
    if client is None:
        return None
    content: list[dict[str, Any]] = [
        {"type": "image", "source": {"type": "base64", "media_type": media_type,
                                     "data": base64.standard_b64encode(image_bytes).decode("ascii")}},
        {"type": "text", "text": f"Customer's note: {note.strip() or '(none)'}\nReply with the JSON object only."},
    ]
    response = _api_call(
        lambda: client.messages.create(
            model=MODEL, max_tokens=600, system=SYSTEM_PROMPT,
            output_config={"effort": "low"},
            messages=[{"role": "user", "content": content}],
        ),
        "scope_job",
    )
    if response is None or response.stop_reason == "refusal":
        return None
    text = "".join(b.text for b in response.content if b.type == "text")
    return parse_json(text)


# --- main entry ---------------------------------------------------------------------


def default_draft(note: str, reason: str) -> dict[str, Any]:
    """Safe fallback draft that a human must review."""
    return {
        "category": "other", "title": "Job from photo (needs review)", "skill": "helper",
        "hours": DEFAULT_HOURS, "hardship": [], "tools": [],
        "safety_flags": [f"needs review: {reason}"],
        "summary": note.strip() or "Could not read the photo; the NGO team will review this job.",
        "needs_review": True,
    }


def scope_job(image_bytes: bytes, note: str = "", ask: Callable[..., dict[str, Any] | None] = ask_vision) -> dict[str, Any]:
    """Turn a photo and note into a validated job draft with fair pay.

    Never raises on bad model output: unknown skill or hardship words are
    mapped or dropped, and an unusable reply yields a "needs review" draft.
    """
    media_type = sniff_media_type(image_bytes or b"")
    raw = ask(image_bytes, note, media_type) if image_bytes else None
    if not isinstance(raw, dict):
        draft = default_draft(note, "could not read the photo" if image_bytes else "no photo given")
        source = "fallback"
    else:
        skill = normalise_skill(raw.get("skill"))
        hours = normalise_hours(raw.get("hours"))
        flags = _str_list(raw.get("safety_flags"))
        needs_review = False
        if skill is None:
            skill, needs_review = "helper", True
            flags.append("needs review: skill level unclear")
        if hours is None:
            hours, needs_review = DEFAULT_HOURS, True
            flags.append("needs review: hours unclear")
        category = str(raw.get("category") or "other").lower().strip()
        if category not in CATEGORIES:
            category = "other"
        draft = {
            "category": category,
            "title": str(raw.get("title") or "Job from photo").strip()[:80],
            "skill": skill,
            "hours": hours,
            "hardship": normalise_hardship(raw.get("hardship")),
            "tools": _str_list(raw.get("tools")),
            "safety_flags": flags,
            "summary": str(raw.get("summary") or note or "").strip()[:300],
            "needs_review": needs_review or category == "other",
        }
        source = "claude"

    draft["fair_min"] = fair_min(draft["hours"], draft["skill"], draft["hardship"])
    draft["explain"] = explain(draft["hours"], draft["skill"], draft["hardship"])
    draft["note"] = note
    draft["source"] = source
    return draft
