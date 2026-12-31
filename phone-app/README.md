# Poori Dihari

**An AI agent for every daily-wage worker.**

In Lahore, painters, plumbers and labourers wait at a chowk each morning, hoping someone picks them. Poori Dihari ("a full day's wage") gives each worker their own AI agent, and each customer one too. The two agents talk, agree a fair price and find the best match. People make the final decision.

![The customer's and the worker's phone side by side](docs/screenshot.png)

## What it does

**For the customer**
- Take a photo of the problem, or choose the type of work
- See a fair hourly price and what it is made of
- Watch the agent talk to at least three workers, see what each one asks for, and get one clear **top pick**
- Approve the total, then pay by cash, Easypaisa or JazzCash

**For the worker**
- **Calendar:** dots on the days with work. Tap a day to see, and hear, that day's jobs by the clock
- **Shartein:** the worker tells their agent their own terms, by voice or by answering four picture questions (how far, what time, lowest pay, other work), and the agent turns down work that breaks them
- See how much of the day's target is already earned
- Get the best job, with simple reasons for it and for the jobs turned down
- Decide how many hours the work needs
- Rate customers too

**For everyone**
- Urdu, Roman Urdu and English
- A speaker button that reads the whole page aloud
- Offers below the fair price are stopped before a worker sees them
- Unsafe posts, such as "come alone at night" or "pay later", are blocked

## Run it

You need [Node.js](https://nodejs.org).

```bash
npm install
npm run dev
```

| Address ending | Shows |
|---|---|
| *(nothing)* | Start screen |
| `#both` | Both phones side by side, best for a demo |
| `#customer` | Customer only |
| `#worker` | Worker only |

No sign-in is needed. On a real phone the app fills the screen. On a computer it shows inside a phone.

## Try the demo

1. Open `#both`.
2. On the customer's phone, tap **Photo lein**, choose a sample photo and tap through to send.
3. On the worker's phone, tap **Sana** to watch the two agents talk.
4. Accept the job on the worker's phone, then confirm it on the customer's.

## What is real and what is sample

This repository is the frontend. The screens and the full flow work. The agents' conversation, photo reading, matching, prices, people and payments are **sample data and simple rules** in `src/backend/mock.ts`, until the backend is connected. See [BACKEND.md](BACKEND.md).

## Project structure

| Path | What it is |
|---|---|
| `src/customer`, `src/worker` | The screens for each side |
| `src/ui` | Shared parts: agents, chai stall, cards, icons |
| `src/backend/types.ts` | The data and functions the screens need |
| `src/backend/mock.ts` | The sample backend, to be replaced |
| `src/i18n.ts` | Every word, in all three languages |
| `src/config.ts` | Settings, such as turning sign-in on |
| `docs/index.html` | The finished app in one file |

## Put it online with GitHub Pages

In the repository, go to **Settings → Pages → Deploy from a branch**, then choose `main` and `/docs`.

After changing the code, update the live page and commit `docs/index.html`:

```bash
npm run pages
```

## Built with

React, TypeScript and Vite.

Icons: [Solar](https://github.com/480-Design/Solar-Icon-Set) by 480 Design, CC BY 4.0. Avatars: [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by Microsoft, MIT.
