# Poori Dihari

**AI agents that find daily-wage workers in Lahore a full day of fairly paid work, the evening before.**

**[Try the live demo](https://poori-dihari.vercel.app/#both)** · [Slides](docs/slides.pdf) · [Setup guide](docs/setup.md)

![The phone app: the customer on the left, the worker on the right](docs/phone-app.png)

Built for **HackX 2026** at LUMS by Team Global Minima.

## The problem

Every morning, labourers wait along roadsides and at chowks, not knowing if they will go home with any money. The question is always the same:

> **"Kya aaj dihari lagay gi?"**
> *Will I get a day's work today?*

That uncertainty comes back every day. No worker wants to go home empty-handed, but he has no way to know the evening before whether he will earn anything tomorrow.

## Our solution

Every worker and every customer has an agent. The worker says once when he is free, what he can do and his lowest rate. The customer describes the job once. The agents then find each other and agree on a price, and both people give the final yes. We designed it to be run by an NGO, not for profit.

It works both ways:

- **Worker first:** Aslam has a free afternoon, so his agent asks nearby customers for work.
- **Customer first:** a customer posts a job, and their agent asks several suitable workers.

![A job from start to finish](docs/how-a-job-gets-done.png)

*The customer picks a time. The agents agree a fair price. The worker says how many hours. The customer books him.*

## What it does

**For workers**
- See tomorrow's earnings, and what is still missing from a full day's wage
- Hear every job read aloud in Urdu, and answer by voice or with one tap
- Set simple terms: how far, what time, lowest pay and what kind of work
- Build a Hunar Card, a record of jobs done and stars earned

**For customers**
- Take a photo of the problem, or pick the job from pictures
- See a fair price and what it is made of
- Compare workers, then book the best one

**For both**
- Urdu, Roman Urdu and English
- Offers below the fair minimum and unsafe job posts are blocked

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

AI proposes and code decides. If the AI is not available, simple rules take over so the service keeps working.

| The AI | Plain code |
|---|---|
| Speaks and negotiates for each side | Calculates the fair minimum wage |
| Chooses between offers and gives reasons | Blocks any price below it |
| Checks job posts for unsafe requests | Keeps each side's price limit private |
| Turns a photo into a draft job | Matches, books slots and prevents clashes |

The full rules are in [How it decides](docs/rules.md).

## Fair pay and safety

- The fair minimum starts from Punjab's minimum wage (Rs 40,000 a month, about Rs 192 an hour), then adds for skill, hard conditions and travel. Every job pays for at least two hours.
- No agent can agree to a price below that minimum. Code enforces this, not the AI.
- Nothing is booked without a yes from both people.
- A worker's lowest rate and a customer's highest budget are never shown to the other side.
- The full address is shared only after both people agree.
- Suspicious job posts are held for a person at the NGO to review.

## Built with

| Part | Technology |
|---|---|
| Phone app | React, TypeScript, Vite, browser speech |
| Backend | Python 3.12, FastAPI, SQLite |
| Agents | Claude API with tool use, and messages in the style of the open A2A standard |
| Tests | pytest |

## Run it

You need Python 3.12.

```bash
git clone https://github.com/IMRANARIF-7/hackx.git
cd hackx
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # macOS / Linux
pip install -r requirements.txt
uvicorn backend.phone_app:app
```

Open http://127.0.0.1:8000/app/#both. It works without an API key, using the built-in rules. To turn on the AI, run the tests or open the live agent screen, see the [setup guide](docs/setup.md).

The [online demo](https://poori-dihari.vercel.app/#both) shows the full design, but its agents follow a script. Run it on your computer to see the real agents.

## Project structure

| Folder | What is inside |
|---|---|
| [`agents/`](agents) | The worker's agent, the customer's agent, the referee and the negotiation |
| [`backend/`](backend) | The API, database, matching, fair pay and bookings |
| [`phone-app/`](phone-app) | The phone app's source code |
| [`frontend/`](frontend) | The phone app, built and ready to open |
| [`web/`](web) | The live agent screen |
| [`vision/`](vision) | Turns a photo into a job |
| [`tests/`](tests) | Automated tests |
| [`scripts/`](scripts), [`demo/`](demo) | Demo runner and saved runs |
| [`docs/`](docs) | Slides, [setup](docs/setup.md), [rules](docs/rules.md), [design](docs/design.md) and the [phone app's backend guide](docs/phone-app-backend.md) |

## Current limits

- This is a prototype. The workers, customers and jobs are sample data, and there is no NGO partner yet.
- Logins, ID checks and payments are not connected.
- Distances are straight lines between areas, not road routes.
- In the connected app, one customer and one worker have phones. The server plays everyone else.

## Next steps

Add accounts and ID checks, pilot with one NGO in one area, then measure how many extra paid days each worker gets.

## Team Global Minima

Imran Arif · Fareesa Atif · Rehaab Raza · Ali Ibrahim

## Licence

[MIT](LICENSE)
