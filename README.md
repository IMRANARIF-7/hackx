# Poori Dihari (backend)

HackX 2026, LUMS. A non-profit platform that gets daily-wage workers in Lahore a full day of fairly paid work. Every worker and every customer has an AI agent; the agents negotiate with each other, a referee blocks unfair deals, and both people give the final yes.

This repo is the FastAPI backend only. The mobile app lives elsewhere and talks to this API.

## Setup

```bash
python -m venv .venv
.venv\Scripts\activate        # Windows
# source .venv/bin/activate   # macOS / Linux
pip install -r requirements.txt
copy .env.example .env        # then put your ANTHROPIC_API_KEY in .env
```

## Run

```bash
uvicorn backend.main:app --reload
python scripts/demo.py
pytest
```

## Layout

- `backend/` API, database, seed data, fair-pay rules, matching, notifications
- `agents/` worker agent, customer agent, referee, negotiation engine
- `vision/` job-photo scoping
- `scripts/` demo runner
- `tests/` pytest suite
- `demo/` demo photos and cached runs

See `CLAUDE.md` for the full spec, rules and demo scenarios.
