# Poori Dihari (backend)

HackX 2026, LUMS. A non-profit platform that gets daily-wage workers in Lahore a full day of fairly paid work. Every worker and every customer has an AI agent. People give their inputs once; the agents negotiate with each other, a referee blocks unfair deals, and both people give the final yes.

This repo is the FastAPI backend only. The mobile app lives elsewhere and talks to this API. See `CLAUDE.md` for the full spec, rules and demo scenarios.

## Install

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # macOS / Linux
pip install -r requirements.txt
```

## Set the API key

```bash
copy .env.example .env          # Windows (cp on macOS / Linux)
```

Put your key in `.env`:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Without a key everything still runs: the agents fall back to the built-in rules and the safety check uses keywords. `GET /health` shows `"llm": true` when the key is picked up.

## Start the server

```bash
uvicorn backend.main:app --reload
```

Open http://127.0.0.1:8000/docs for the interactive API. Useful calls, in order:

| Step | Call |
|---|---|
| Load the demo data | `POST /demo/reset` |
| Start Aslam's gap fill | `POST /agents/run-night?worker_id=aslam` |
| Poll | `GET /agents/status?run_id=...` |
| Read the conversation | `GET /agents/log?run_id=...&viewer=customer:B` (viewer is required) |
| Humans decide | `GET /notifications?user=worker:aslam` then `POST /deals/{deal_id}/confirm` with `{"user": "worker:aslam", "answer": "yes"}` |
| Worker's day | `GET /workers/aslam/plan`, `GET /workers/aslam/hunar` |
| Customer posts a job | `POST /jobs`, or `POST /jobs/from-photo` (multipart image + note) for an AI draft |
| Customer-initiated run | `POST /agents/run-job/job_D` |
| Cancel and auto replan | `POST /deals/{deal_id}/cancel` with `{"user": "customer:B", "reason": "..."}` |

Notifications expire after 30 minutes; a background check then offers the standby deal.

## Run the demo script

```bash
python scripts/demo.py            # Claude agents if a key is set, otherwise rules
python scripts/demo.py --no-llm   # force the rule-based agents
python -m agents.engine --demo worker   # just scenario 1
python -m agents.engine --demo job      # just scenario 2
python scripts/scope_photos.py          # photo -> job drafts for demo/photos/*
pytest                                  # test suite
```

The demo resets the seed, runs scenario 1, confirms the deal from both sides, cancels it to show auto replan, then runs scenario 2, printing everything with rich.

## Offline demo mode

Successful runs are saved to `demo/cached_runs/worker.json` and `demo/cached_runs/job.json`. To demo without internet or a key, add to `.env`:

```
DEMO_OFFLINE=1
```

`run-night` and `run-job` then replay the cached conversation into the log with the original timing (gaps capped at 3 s), create fresh deals and notifications, and never call Claude. The confirm flow works as normal on the replayed deals.

## Expose the server for the phone app

```bash
ngrok http 8000
```

Use the `https://...ngrok-free.app` URL as the API base in the mobile app. CORS is open, so no extra setup is needed. On a shared Wi-Fi you can instead run `uvicorn backend.main:app --host 0.0.0.0` and use your laptop's LAN IP.

## Layout

- `backend/` API (`main.py`), database (`db.py`), seed data, fair-pay rules, matching, deals, notifications
- `agents/` Claude wrapper (`llm.py`), worker agent, customer agent, referee, negotiation engine
- `vision/` photo-to-job scoping
- `scripts/` demo runner and photo script
- `tests/` pytest suite
- `demo/` demo photos and cached runs
