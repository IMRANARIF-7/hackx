# Poori Dihari

**AI agents that help daily-wage workers in Lahore get a full day of fairly paid work.**

HackX 2026, LUMS. Team Global Minima: Imran Arif, Fareesa Atif, Rehaab Raza, Ali Ibrahim.

![The phone app: customer on the left, worker on the right](docs/phone-app.png)

Slides: [docs/slides.pdf](docs/slides.pdf)

## The problem

A daily-wage worker often gets a job for two or three hours and then loses the rest of the day. He has no way to know who nearby needs him next, and little power to ask for a fair price. Customers, meanwhile, struggle to find a reliable worker for a small job.

## Our solution

Every worker and every customer has an agent. The worker says once when he is free, what he can do and his lowest rate. The customer describes the job once. The agents then find each other and agree on a price, and both people give the final yes. We designed it to be run by an NGO, not for profit.

It works both ways:

- **Worker first:** Aslam has a free afternoon, so his agent asks nearby customers for work.
- **Customer first:** a customer posts a job, and their agent asks several suitable workers.

## How it works

```mermaid
flowchart LR
  A[Worker is free] --> M[Match up to 5 nearby options]
  B[Customer posts a job] --> S[Safety check] --> M
  M --> N[Agents negotiate, 3 rounds at most]
  N <--> R[Referee checks every price]
  N --> H[Both people say yes]
  H --> K[Slot booked, address shared]
  K -->|Someone cancels| M
```

## Where the AI is

| Claude does | Plain code does |
|---|---|
| Speaks and negotiates for each side | Calculates the fair minimum wage |
| Chooses between offers and gives reasons | Blocks any price below it |
| Checks job posts for unsafe requests | Keeps each side's price limit private |
| Turns a photo into a draft job | Matches, books slots and prevents clashes |

AI proposes and code decides. If Claude is not available, simple rules take over so the service keeps working. The badge at the top of the live screen shows which one is running.

## Two ways to see it

### 1. Phone app prototype

`frontend/index.html` shows the full design for workers and customers, in Urdu, Roman Urdu and English, with read-aloud. Open the file in Chrome, or start the server and go to http://127.0.0.1:8000

**The people are samples and the agents' replies are scripted.** It is not connected to the backend yet.

1. Choose **English**, then **Both phones**.
2. On the customer's phone, tap **Take a photo**, pick the first sample, tap **Next** three times, then **Send my agent**.
3. Tap **Close both apps**. After about 20 seconds the deal arrives on the worker's phone.
4. Say yes on both phones. The worker's day is full.
5. Try **Try a low price** and **Try an unsafe post** to see them blocked.

### 2. Live agents, connected to the backend

![The live screen](docs/live-agents.png)

Start the server and go to http://127.0.0.1:8000/live/. This simpler screen runs the real backend: Claude agents with an API key, simple rules without one.

1. Tap **Find work for my free time**. The referee blocks Customer A's Rs 400 offer, because the fair minimum is Rs 610.
2. Accept as Aslam, then book as the customer. His day grows and the address appears.
3. Cancel the booking. The agent starts looking for a replacement by itself.
4. Post a job of your own. The fair price updates as you fill in the form.

## Fair pay

The fair minimum uses Punjab's minimum wage (Rs 40,000 a month, about Rs 192 an hour), then adds for skill, hard conditions and travel over 5 km. Every job pays for at least two hours. See `backend/fair_pay.py`. The phone app prototype uses a sample base rate of Rs 250 an hour instead.

## Responsible AI

- No booking happens without a yes from both people.
- No agent can agree to a price below the fair minimum. Code enforces this, not the AI.
- A worker's lowest rate and a customer's highest budget are not shown to the other side.
- The address is shared only after both people agree.
- Suspicious job posts are held for a person at the NGO to review.

## Current limits

- This is a prototype. The workers, customers and jobs are sample data, and we do not have an NGO partner yet.
- There is no login, so the demo lets you switch between people. Real use needs accounts and secure access.
- Distances are straight lines between areas, not road routes.
- The phone app is not connected to the backend yet, so its agents are scripted.
- On the live screen, Urdu covers only the worker's labels.
- No payments are handled.

## Next steps

Connect the phone app to the backend, add accounts and ID checks, pilot with one NGO in one area, then measure extra paid hours per worker.

# Setup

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

Open http://127.0.0.1:8000 for the phone app, http://127.0.0.1:8000/live/ for the live agents, or http://127.0.0.1:8000/docs for the interactive API. Useful calls, in order:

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

Successful runs with Claude are saved to `demo/cached_runs/worker.json` and `demo/cached_runs/job.json`. To demo without internet or a key, add to `.env`:

```
DEMO_OFFLINE=1
```

`run-night` and `run-job` then replay the cached conversation into the log with the original timing (gaps capped at 3 s), create fresh deals and notifications, and never call Claude. The confirm flow works as normal on the replayed deals.

## Open it on a phone

```bash
ngrok http 8000
```

Open the `https://...` address it prints. On a shared Wi-Fi you can instead run `uvicorn backend.main:app --host 0.0.0.0` and open your laptop's LAN IP on port 8000.

## Layout

- `frontend/` the phone app prototype (built React app in one file)
- `web/` the live agent screen (HTML, CSS and JavaScript, no build step)
- `docs/` slides and screenshots
- `backend/` API (`main.py`), database (`db.py`), seed data, fair-pay rules, matching, deals, notifications
- `agents/` Claude wrapper (`llm.py`), worker agent, customer agent, referee, negotiation engine
- `vision/` photo-to-job scoping
- `scripts/` demo runner and photo script
- `tests/` pytest suite
- `demo/` demo photos and cached runs

## Licence

MIT. See `LICENSE`.
