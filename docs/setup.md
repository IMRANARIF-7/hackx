# Setup guide

How to install, run and test Poori Dihari. Run every command from the top folder of the project.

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
uvicorn backend.phone_app:app
```

| Address | What it shows |
|---|---|
| http://127.0.0.1:8000/app/#both | The phone app on the real agents |
| http://127.0.0.1:8000 | The scripted phone app |
| http://127.0.0.1:8000/live/ | The live agent screen |
| http://127.0.0.1:8000/docs | The interactive API |

## Use the API

Useful calls, in order:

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
python scripts/demo.py            # AI agents if a key is set, otherwise rules
python scripts/demo.py --no-llm   # force the rule-based agents
python -m agents.engine --demo worker   # just scenario 1
python -m agents.engine --demo job      # just scenario 2
python scripts/scope_photos.py          # photo -> job drafts for demo/photos/*
pytest                                  # test suite
```

The demo resets the seed, runs scenario 1, confirms the deal from both sides, cancels it to show auto replan, then runs scenario 2, printing everything with rich.

## Offline demo mode

Successful runs with AI are saved to `demo/cached_runs/worker.json` and `demo/cached_runs/job.json`. To demo without internet or a key, add to `.env`:

```
DEMO_OFFLINE=1
```

`run-night` and `run-job` then replay the cached conversation into the log with the original timing (gaps capped at 3 s), create fresh deals and notifications, and never call the AI. The confirm flow works as normal on the replayed deals.

## Open it on a phone

```bash
ngrok http 8000
```

Open the `https://...` address it prints. On a shared Wi-Fi you can instead run `uvicorn backend.main:app --host 0.0.0.0` and open your laptop's LAN IP on port 8000.

## The live agent screen

![The live agent screen](live-agents.png)

Start the server and go to http://127.0.0.1:8000/live/. This simpler screen runs the real backend: AI agents with an API key, simple rules without one.

1. Tap **Find work for my free time**. The referee blocks Customer A's Rs 400 offer, because the fair minimum is Rs 610.
2. Accept as Aslam, then book as the customer. His day grows and the address appears.
3. Cancel the booking. The agent starts looking for a replacement by itself.
4. Post a job of your own. The fair price updates as you fill in the form.
