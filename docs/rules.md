# How it decides

The inputs, prices and rules behind every match and deal.

## Inputs

- **Worker:** free time slots, ask per hour, lowest per hour, area and radius (km), transport, skills and level (unskilled/helper/skilled), tools owned, daily target, trade he is learning, jobs he won't do, rating, jobs done, verified.
- **Customer job:** description, date and time (or a flexible window), offer and max fee, skill level needed, hours, number of workers, hardship (heavy/dirty/height/weather/odd_hours/urgent), tools provided, urgency, preferences (min rating, female worker), area.
- **Customer:** area, rating, opted in to agent contact, saved flexible jobs.

## Fair pay (`backend/fair_pay.py`, plain code, no AI)

`fair_min = round_up_to_10(192.31 * max(hours, 2) * skill * (1 + min(sum(hardship), 0.5))) + allowances`

- skill: unskilled 1.0, helper 1.25, skilled 1.5
- hardship: heavy .20, dirty .20, height .20, weather .10, odd_hours .15, urgent .10 (total capped at +50%)
- allowances: travel over 5 km +100, worker brings own equipment +100
- Checks: helper 2.5 hrs = 610; unskilled 3 hrs heavy = 700; skilled 1 hr = 580; skilled 1 hr + travel 9 km = 680

## Price rules

- Worker's ask for a job = ask_per_hour * hours. Worker's lowest for a job = max(lowest_per_hour * hours, fair_min).
- Deal zone = from the worker's lowest to the customer's max. If it's empty there is no deal, and both sides are told what would close the gap.
- At most 3 rounds. If a deal zone exists but nobody has accepted, the referee settles at the middle of the zone, rounded up to 10.

## Rules the code must always keep

1. Filter first: only the top 5 matches (from backend/matching.py) negotiate.
2. No deal below fair_min. The referee enforces this in code, not with AI.
3. Agents never reveal their owner's lowest or max price. Code checks every message.
4. AI proposes, code decides: prices, locks and settling are checked in code.
5. Nothing is booked without a human yes. Notifications expire after 30 minutes, then the standby deal is offered.
6. The first confirmed deal locks that time slot, and all other negotiations for that slot are cancelled.
7. A customer only sees their own messages. Always filter the log by viewer.
8. The address is shared only after both sides confirm.
9. Agents never accept a job type in the worker's "won't do" list.

## Demo scenarios (loaded by `backend/seed.py`)

**Scenario 1, worker-initiated**

- Worker Aslam: helper, Township, learning painting, target 1800, confirmed 1100 (09:00-11:00 garden DHA Phase 5, 450; 12:00-14:00 furniture Model Town, 650), free 14:00-18:00, radius 10 km, bus, asks 280/hr, lowest 245/hr, rating 4.8, 46 jobs.
- Customer A: painter's helper, 2.5 hrs from 14:00, offer 400, max 450. The referee blocks it (fair_min 610).
- Customer B: helper for Ustad Rafiq's painting job, Model Town, 2.5 hrs from 14:00, offer 650, max 700.
- Customer C: brick shifting, Iqbal Town, 3 hrs from 14:00, heavy, offer 700, max 750.
- Expected: Aslam's agent picks B (fair pay, teaches painting) at 650-700 and keeps C on standby.

**Scenario 2, customer-initiated**

- Customer D: kitchen tap leak, DHA Phase 6, skilled plumber, 1 hr, tomorrow 10:00, offer 600, max 700, min rating 4.5.
- Workers: Bilal (skilled plumber, DHA, 3 km, asks 400/hr, lowest 320/hr, rating 4.9, free 09:00-13:00); Kamran (skilled plumber, Gulberg, 9 km, asks 450/hr, lowest 350/hr, rating 4.6, free 10:00-12:00); Javed (unskilled, Shahdara, free all day).
- Expected: Javed is filtered out (skill). Bilal and Kamran negotiate. D's agent picks Bilal at about 600-650.

## Message format

Every agent message is saved in `agent_log` with these fields:

```
{"id", "run_id", "round", "from": "worker:aslam" | "customer:B" | "referee" | "platform", "to", "type": "work_request|job_request|offer|counter|accept|decline|blocked|decision|ask_human|system", "job_id", "hours", "price", "fair_min", "status": "passed|blocked", "text", "deal_id", "created_at"}
```
