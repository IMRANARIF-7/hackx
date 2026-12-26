"""Connects the phone app to the real agents and the database.

Start it with::

    uvicorn backend.phone_app:app

and open http://127.0.0.1:8000/app/#both . Everything from ``backend.main`` still works.

The phone app reads one object, ``GET /app/state`` (the ``State`` type in
phone-app/src/backend/types.ts), once a second, and calls the small POST
routes below when somebody taps a button. Prices, matching, bookings and
the agents are the same code the live screen uses; this file only adds what
the phone app needs on top: names in Urdu, a rate for each trade, the steps
after a booking, and the news lists.
"""

from __future__ import annotations

import json
import logging
import math
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Callable

from fastapi import File, HTTPException, UploadFile
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel, Field

from agents import referee
from agents.engine import Negotiation
from agents.llm import ask_claude_json, llm_available, run_agent
from backend import deals
from backend.db import Database, new_id
from backend.fair_pay import fair_min
from backend.main import create_app
from backend.matching import distance_km, match_workers_for_job
from backend.notifications import NOTIFICATION_MINUTES, standby_for
from vision.scope import scope_job

log = logging.getLogger(__name__)

DB_PATH = os.environ.get("POORI_PHONE_DB", "phone_app.db")
PAGE = Path(__file__).resolve().parents[1] / "frontend" / "connected.html"
ME, HER = "akram", "sana"          # the two people whose phones are on screen

# --- extra tables --------------------------------------------------------------------

SCHEMA = """
CREATE TABLE IF NOT EXISTS app_people (      -- how a person looks in the app
    id TEXT PRIMARY KEY, en TEXT, roman TEXT, ur TEXT, look INTEGER,
    ratings INTEGER DEFAULT 0, jobs INTEGER DEFAULT 0, pays_on_time INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS worker_rates (    -- a worker charges a different rate for each trade
    worker_id TEXT REFERENCES workers(id), trade TEXT,
    ask_per_hour REAL, lowest_per_hour REAL, PRIMARY KEY (worker_id, trade));
CREATE TABLE IF NOT EXISTS worker_terms (    -- what a worker will and will not do: a ready condition, or his own words
    worker_id TEXT REFERENCES workers(id), term TEXT, words TEXT);
CREATE TABLE IF NOT EXISTS app_jobs (        -- one job's progress, from first talk to payment
    job_id TEXT PRIMARY KEY REFERENCES jobs(id),
    trade TEXT, addons TEXT DEFAULT '[]', at INTEGER, guess REAL, hours REAL DEFAULT 0,
    area TEXT, detail TEXT DEFAULT '', budget REAL, fair REAL, rate REAL, price REAL DEFAULT 0,
    phase TEXT, worker_id TEXT DEFAULT '', run_id TEXT, deal_id TEXT, refused TEXT DEFAULT '[]', why TEXT,
    worker_yes INTEGER DEFAULT 0, customer_yes INTEGER DEFAULT 0, pay TEXT DEFAULT 'cash',
    customer_paid INTEGER DEFAULT 0, money_missing INTEGER DEFAULT 0,
    stars INTEGER DEFAULT 0, customer_stars INTEGER DEFAULT 0, repeat TEXT);
CREATE TABLE IF NOT EXISTS app_events (      -- the news list on each phone
    id INTEGER PRIMARY KEY AUTOINCREMENT, side TEXT, at INTEGER, kind TEXT,
    job_id TEXT, worker_id TEXT, amount REAL, fair REAL);
CREATE TABLE IF NOT EXISTS agent_trace (     -- who wrote each message (AI or rules) and the tools it used
    message_id TEXT PRIMARY KEY, source TEXT, tools TEXT DEFAULT '[]');
CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT);
"""
APP_TABLES = ("agent_trace", "app_events", "app_jobs", "worker_terms", "worker_rates", "app_people", "app_settings")

# --- the app's words, in the backend's words --------------------------------------------

TRADES: dict[str, dict[str, Any]] = {
    "paint": {"type": "painting", "skill": "skilled", "hours": 2, "text": "Wall painting"},
    "tap": {"type": "plumbing", "skill": "skilled", "hours": 2, "text": "Tap or pipe repair"},
    "electric": {"type": "electrical", "skill": "skilled", "hours": 2, "text": "Electrical repair"},
    "labour": {"type": "loading", "skill": "unskilled", "hours": 4, "text": "Loading and shifting"},
    "brick": {"type": "masonry", "skill": "skilled", "hours": 4, "text": "Brick work"},
    "wood": {"type": "carpentry", "skill": "skilled", "hours": 2, "text": "Door or wood repair"},
}
TRADE_OF = {t["type"]: k for k, t in TRADES.items()}
ADDONS = ["ladder", "tools", "heavy", "rubbish"]
HARD = {"ladder": "height", "heavy": "heavy", "rubbish": "dirty"}
ADDON_TEXT = {"ladder": "high place", "tools": "worker brings tools", "heavy": "heavy weight", "rubbish": "take rubbish away"}
AREAS = {
    "shehar": ("Walled City", 31.583, 74.315), "shalimar": ("Shalimar", 31.588, 74.382), "iqbal": ("Iqbal Town", 31.513, 74.285),
    "gulberg": ("Gulberg", 31.52, 74.35), "cantt": ("Cantt", 31.525, 74.385), "model": ("Model Town", 31.485, 74.325),
    "johar": ("Johar Town", 31.468, 74.275), "dha": ("DHA", 31.472, 74.405), "wapda": ("Wapda Town", 31.43, 74.265),
}


def rate_for(trade: str, addons: list[str], hours: float | None = None) -> int:
    """The fair minimum for one hour of this job, from the same rule the referee uses."""
    t, h = TRADES[trade], hours or TRADES[trade]["hours"]
    return math.ceil(fair_min(h, t["skill"], [HARD[a] for a in addons if a in HARD], 0, "tools" in addons) / h)


def quote(trade: str, addons: list[str]) -> dict[str, Any]:
    """The price of one hour and what it is made of."""
    h = TRADES[trade]["hours"]
    base = math.ceil(fair_min(h, "unskilled") / h)
    lines, total = [{"kind": "base", "amount": base}], base
    for kind, now in [("skill", rate_for(trade, []))] + [
            (a, rate_for(trade, [x for x in ADDONS[:i + 1] if x in addons])) for i, a in enumerate(ADDONS) if a in addons]:
        if now > total:
            lines.append({"kind": kind, "amount": now - total})
        total = max(total, now)
    return {"total": total, "lines": lines}


def all_quotes() -> dict[str, Any]:
    """Every price the app can show, so it never works out a wage by itself."""
    out = {}
    for trade in TRADES:
        for bits in range(16):
            addons = [a for i, a in enumerate(ADDONS) if bits >> i & 1]
            out[f"{trade}:{','.join(addons)}"] = quote(trade, addons)
    return out


QUOTES = all_quotes()

# --- sample people -------------------------------------------------------------------------

# id, names, look, jobs, rating, km east and north of Sana's home, {trade: (asks, lowest)}
WORKERS = [
    ("akram", ("Akram", "Akram", "اکرم"), 0, 46, 4.8, (1.2, 0.2), {"paint": (360, 290), "labour": (240, 195)}),
    ("naveed", ("Naveed", "Naveed", "نوید"), 1, 31, 4.6, (2.2, 1.0), {"paint": (385, 310), "brick": (370, 310), "labour": (250, 210)}),
    ("yousaf", ("Yousaf", "Yousaf", "یوسف"), 2, 58, 4.9, (1.8, -0.2), {"tap": (365, 290)}),
    ("bilal", ("Bilal", "Bilal", "بلال"), 3, 39, 4.7, (0.6, 2.0), {"electric": (365, 290)}),
    ("imran", ("Imran", "Imran", "عمران"), 1, 22, 4.5, (2.9, 0.6), {"tap": (380, 305), "electric": (380, 305)}),
    ("rashid", ("Rashid", "Rashid", "راشد"), 2, 64, 4.7, (0.7, -1.3), {"labour": (245, 200), "brick": (360, 295)}),
    ("tariq", ("Tariq", "Tariq", "طارق"), 2, 27, 4.6, (2.0, 1.8), {"wood": (360, 290)}),
    ("salman", ("Salman", "Salman", "سلمان"), 3, 18, 4.5, (3.9, 0.8), {"paint": (370, 300), "brick": (375, 305), "wood": (375, 305)}),
    ("zahid", ("Zahid", "Zahid", "زاہد"), 0, 12, 4.2, (1.6, -1.5), {"tap": (360, 300), "electric": (360, 300), "wood": (355, 300)}),
]
# id, names, look, rating, ratings, jobs, pays on time, area, address
CUSTOMERS = [
    ("sana", ("Sana", "Sana", "ثنا"), 4, 4.7, 9, 9, 1, "johar", "House 12, Block G"),
    ("hamid", ("Mr Hamid", "Hamid Sahab", "حامد صاحب"), 5, 4.9, 21, 23, 1, "model", "House 40, Block C"),
    ("rubina", ("Rubina", "Rubina", "روبینہ"), 6, 4.6, 7, 8, 1, "model", "House 9, Block J"),
    ("kashif", ("Kashif Store", "Kashif Store", "کاشف اسٹور"), 7, 3.9, 14, 16, 0, "iqbal", "Shop 3, Moon Market"),
    ("khan", ("Mrs Khan", "Khan Sahiba", "خان صاحبہ"), 6, 4.8, 12, 12, 1, "model", "House 71, Block B"),
    ("hina", ("Hina", "Hina", "حنا"), 6, 0, 0, 0, 0, "iqbal", "House 7, Neelam Block"),
]
# customer, trade, addons, tomorrow at, hours, offers an hour, most an hour (private)
OPEN_JOBS = [
    ("rubina", "paint", [], 15, 2, 330, 400),
    ("kashif", "labour", ["heavy"], 16, 3, 170, 190),       # below the fair minimum: the referee stops it
    ("khan", "labour", [], 14, 2, 210, 240),
    ("hina", "paint", ["ladder"], 11, 2, 350, 380),
]


def day_ms(days: int, hour: int) -> int:
    d = datetime.now().replace(hour=hour, minute=0, second=0, microsecond=0) + timedelta(days=days)
    return int(d.timestamp() * 1000)


def when(at: int, hours: float) -> tuple[str, str, str]:
    """(date, start, end) in the laptop's own time zone."""
    a = datetime.fromtimestamp(at / 1000)
    minutes = a.hour * 60 + a.minute + round(hours * 60)
    return a.date().isoformat(), a.strftime("%H:%M"), f"{minutes // 60:02d}:{minutes % 60:02d}"


# --- small database helpers ----------------------------------------------------------------


def rows(db: Database, sql: str, *args: Any) -> list[dict[str, Any]]:
    return [dict(r) for r in db.conn.execute(sql, args).fetchall()]


def run(db: Database, sql: str, *args: Any) -> None:
    db.conn.execute(sql, args)
    db.conn.commit()


def get(db: Database, key: str, default: str = "0") -> str:
    found = rows(db, "SELECT value FROM app_settings WHERE key = ?", key)
    return found[0]["value"] if found else default


def put(db: Database, key: str, value: Any) -> None:
    run(db, "INSERT OR REPLACE INTO app_settings VALUES (?, ?)", key, str(value))


def now(db: Database) -> int:
    """The app's clock. The demo can move it forward to the work day."""
    return int(time.time() * 1000) + int(float(get(db, "skip")))


def app_job(db: Database, job_id: str | None) -> dict[str, Any] | None:
    found = rows(db, "SELECT * FROM app_jobs WHERE job_id = ?", job_id)
    if not found:
        return None
    j = found[0]
    return {**j, "addons": json.loads(j["addons"]), "refused": json.loads(j["refused"]), "why": json.loads(j["why"] or "null"),
            "customer_id": (db.get_job(job_id) or {}).get("customer_id")}


def patch(db: Database, job_id: str, **f: Any) -> None:
    vals = [json.dumps(v) if isinstance(v, (list, dict)) else v for v in f.values()]
    run(db, f"UPDATE app_jobs SET {', '.join(k + ' = ?' for k in f)} WHERE job_id = ?", *vals, job_id)


def news(db: Database, side: str, kind: str, job_id: str | None = None, worker_id: str | None = None,
         amount: float | None = None, fair: float | None = None) -> None:
    run(db, "INSERT INTO app_events (side, at, kind, job_id, worker_id, amount, fair) VALUES (?,?,?,?,?,?,?)",
        side, now(db), kind, job_id, worker_id, amount, fair)


def forget(db: Database, job_id: str) -> None:
    """A changed job must not leave old good news behind."""
    run(db, "DELETE FROM app_events WHERE job_id = ? AND kind IN ('booked', 'worker_found', 'best_job')", job_id)


def add_job(db: Database, customer_id: str, trade: str, addons: list[str], at: int, hours: float, offer: float, top: float,
            area: str, detail: str, phase: str, note: str = "", lat: float | None = None, lng: float | None = None) -> str:
    """Save a job in ``jobs`` (what the agents read) and ``app_jobs`` (what the phones show)."""
    t, (name, a_lat, a_lng) = TRADES[trade], AREAS.get(area) or AREAS["johar"]
    date, start, end = when(at, hours)
    extras = ", ".join(ADDON_TEXT[a] for a in addons)
    text = t["text"] + (f" ({extras})" if extras else "") + (f". Note: {note}" if note else "")
    job_id = db.insert_job({
        "id": new_id("job"), "customer_id": customer_id, "description": text, "job_type": t["type"], "date": date, "start_time": start,
        "end_time": end, "offer": offer * hours, "max_fee": top * hours, "skill_level": t["skill"], "hours": hours,
        "hardship": [HARD[a] for a in addons if a in HARD], "tools_provided": int("tools" not in addons),
        "area": name, "lat": lat or a_lat, "lon": lng or a_lng})
    run(db, "INSERT INTO app_jobs (job_id, trade, addons, at, guess, area, detail, budget, fair, rate, phase) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        job_id, trade, json.dumps(addons), at, hours, area, detail, top, rate_for(trade, addons, hours), offer, phase)
    return job_id


def seed(db: Database) -> None:
    """Empty the phone app's database and fill it with the sample people and jobs."""
    for table in APP_TABLES:
        db.conn.execute(f"DELETE FROM {table}")
    db.clear()
    _, home_lat, home_lng = AREAS["johar"]
    days = [(datetime.now() + timedelta(days=d)).date().isoformat() for d in [1, 0, *range(2, 60)]]   # tomorrow first
    for wid, (en, ro, ur), look, done, rating, (east, north), rates in WORKERS:
        ask, low = next(iter(rates.values()))
        kinds = [TRADES[t]["type"] for t in rates]
        db.insert_worker({
            "id": wid, "name": en, "skill_level": "skilled", "skills": kinds, "area": "Johar Town",
            "lat": home_lat + north / 111, "lon": home_lng + east / 94.7, "radius_km": 30, "transport": "motorbike",
            "ask_per_hour": ask, "lowest_per_hour": low, "tools": ["own tools"], "daily_target": 1800,
            "wont_do": [t["type"] for t in TRADES.values() if t["type"] not in kinds],
            "free_slots": [{"date": d, "start": "06:00", "end": "23:00"} for d in days],
            "rating": rating, "jobs_done": done, "verified": 1})
        run(db, "INSERT INTO app_people (id, en, roman, ur, look) VALUES (?,?,?,?,?)", wid, en, ro, ur, look)
        for trade, (a, b) in rates.items():
            run(db, "INSERT INTO worker_rates VALUES (?,?,?,?)", wid, trade, a, b)
    for cid, (en, ro, ur), look, rating, ratings, jobs, on_time, area, address in CUSTOMERS:
        name, lat, lng = AREAS[area]
        db.insert_customer({"id": cid, "name": en, "area": name, "lat": lat, "lon": lng, "address": f"{address}, {name}", "rating": rating})
        run(db, "INSERT INTO app_people VALUES (?,?,?,?,?,?,?,?)", cid, en, ro, ur, look, ratings, jobs, on_time)

    def past(cid: str, trade: str, at: int, hours: int, rate: int, wid: str, area: str, detail: str, phase: str) -> str:
        jid = add_job(db, cid, trade, [], at, hours, rate, rate, area, detail, phase)
        job = db.get_job(jid)
        db.update_job(jid, status="booked")
        did = db.insert_deal({"job_id": jid, "worker_id": wid, "customer_id": cid, "price": rate * hours, "hours": hours, "fair_min": 0,
                              "date": job["date"], "start_time": job["start_time"], "end_time": job["end_time"], "status": "booked",
                              "worker_answer": "yes", "customer_answer": "yes"})
        db.insert_schedule({"worker_id": wid, "date": job["date"], "start_time": job["start_time"], "end_time": job["end_time"],
                            "title": job["description"], "area": job["area"], "price": rate * hours, "job_id": jid, "deal_id": did})
        patch(db, jid, worker_id=wid, deal_id=did, hours=hours, price=rate * hours, rate=rate, worker_yes=1, customer_yes=1)
        return jid

    old = past("sana", "tap", day_ms(-3, 9), 2, 340, "yousaf", "johar", "House 12, Block G", "paid")
    patch(db, old, customer_paid=1, stars=5, customer_stars=5, repeat="no")
    past("khan", "paint", day_ms(3, 10), 3, 400, ME, "gulberg", "House 7, Block L", "booked")
    first = past("hamid", "paint", day_ms(1, 7), 2, 550, ME, "model", "House 40, Block C", "booked")
    put(db, "first_job", first)
    news(db, "worker", "booked", first, amount=1100)
    news(db, "customer", "finished", old, "yousaf", 680)
    news(db, "customer", "got_rated", old, "yousaf", 5)
    run(db, "UPDATE app_events SET at = at - 259200000 WHERE job_id = ?", old)
    for cid, trade, addons, hour, hours, offer, top in OPEN_JOBS:
        area, address = next((c[7], c[8]) for c in CUSTOMERS if c[0] == cid)
        add_job(db, cid, trade, addons, day_ms(1, hour), hours, offer, top, area, address, "open")


# --- the worker's own conditions ("shartein") ------------------------------------------------

TERMS = ("light", "pay", "near", "short", "day", "cash", "stars", "friday")
NEAR_KM, SHORT_HOURS, SUNSET, GOOD_STARS = 5, 3, 18, 4          # what the ready conditions mean


def terms_of(db: Database, worker_id: str = ME) -> tuple[list[str], list[str]]:
    """(ready conditions, conditions in his own words)."""
    r = rows(db, "SELECT term, words FROM worker_terms WHERE worker_id = ? ORDER BY rowid", worker_id)
    return [x["term"] for x in r if x["term"]], [x["words"] for x in r if x["words"]]


def broken(db: Database, j: dict[str, Any], worker_id: str = ME) -> str | None:
    """The first ready condition this job does not meet. Plain code, so the agent can never forget one."""
    ready, _ = terms_of(db, worker_id)
    if not ready:
        return None
    start = datetime.fromtimestamp(j["at"] / 1000)
    ends = start.hour + start.minute / 60 + j["guess"]
    c, p = db.get_customer(j["customer_id"]), rows(db, "SELECT * FROM app_people WHERE id = ?", j["customer_id"])[0]
    breaks = {
        "light": "heavy" in j["addons"] or j["trade"] in ("labour", "brick"), "near": distance_km(db.get_worker(worker_id), db.get_job(j["job_id"])) > NEAR_KM,
        "short": j["guess"] > SHORT_HOURS, "day": ends > SUNSET, "cash": bool(p["jobs"]) and not p["pays_on_time"],
        "stars": (c["rating"] or 5) < GOOD_STARS, "friday": start.weekday() == 4,
    }
    return next((t for t in ready if breaks.get(t)), None)


OWN_PROMPT = """A daily-wage worker in Lahore gave his agent conditions in his own words (English, Urdu or Roman Urdu).
You get his conditions and a list of jobs. Reply with ONLY a JSON object {"breaks": [ids of the jobs that clearly break a condition]}.
Only list a job when its details show it breaks a condition. If a job does not say, do not list it."""


def breaks_own(db: Database, jobs: list[dict[str, Any]], use_ai: bool) -> set[str]:
    """Jobs that break a condition the worker gave in his own words. Only AI can read these; with no AI none are ruled out."""
    _, own = terms_of(db)
    if not own or not jobs or not use_ai:
        return set()
    told = []
    for j in jobs:
        job, c = db.get_job(j["job_id"]), db.get_customer(j["customer_id"])
        told.append({"id": j["job_id"], "work": job["description"], "day": f"{datetime.fromtimestamp(j['at'] / 1000):%A}", "start": job["start_time"],
                     "end": job["end_time"], "area": job["area"], "customer": c["name"], "customer_rating": c["rating"]})
    a = ask_claude_json(OWN_PROMPT, json.dumps({"conditions": own, "jobs": told}, ensure_ascii=False), max_tokens=300)
    bad = (a or {}).get("breaks")
    return {j["job_id"] for j in jobs} & {str(x) for x in bad} if isinstance(bad, list) else set()


# --- the agents ----------------------------------------------------------------------------

_turn = threading.local()


def traced_agent(system: str, context: dict[str, Any], tools: Any = ()) -> dict[str, Any] | None:
    """``run_agent``, noting which tools the agent chose to use."""
    def watch(tool: Any) -> Any:
        def fn(**args: Any) -> Any:
            out = tool.fn(**args)
            _turn.tools.append({"name": tool.name, "result": out})
            return out
        return replace(tool, fn=fn)
    return run_agent(system, context, [watch(t) for t in tools])


class PhoneNegotiation(Negotiation):
    """The same negotiation, with a rate for each trade and with the talks running side by side."""

    refused: tuple[str, ...] = ()
    unfit: frozenset[str] | set[str] = frozenset()      # jobs that break one of Akram's conditions

    def rated(self, worker: dict[str, Any], job: dict[str, Any]) -> dict[str, Any]:
        """The worker with his rate for this trade. Harder work costs more, in step with the fair minimum."""
        trade = TRADE_OF.get(job["job_type"], "paint")
        r = rows(self.db, "SELECT * FROM worker_rates WHERE worker_id = ? AND trade = ?", worker["id"], trade)
        if not r:
            return worker
        firm = 1.1 if worker["id"] == ME and "pay" in terms_of(self.db)[0] else 1      # "I want better pay"
        h = float(job["hours"])
        harder = fair_min(h, job["skill_level"], job.get("hardship") or [], 0, not job["tools_provided"]) / fair_min(h, job["skill_level"])
        return {**worker, "ask_per_hour": round(r[0]["ask_per_hour"] * harder * firm / 5) * 5, "lowest_per_hour": round(r[0]["lowest_per_hour"] * harder * firm / 5) * 5}

    def make_thread(self, job: Any, customer: Any, worker: Any, distance: float, teaches: bool) -> Any:
        if worker["id"] in self.refused or (worker["id"] == ME and job["id"] in self.unfit) or (self.mode == "worker" and customer["id"] == HER):
            return None
        return super().make_thread(job, customer, self.rated(worker, job), distance, teaches)

    def turn(self, thread: Any, side: str, stage: str, ctx: dict[str, dict[str, Any]]) -> dict[str, Any]:
        _turn.tools = []
        if side == "worker":
            w = {**ctx[thread.worker_id], **{k: thread.worker[k] for k in ("ask_per_hour", "lowest_per_hour")}}
            msg = self.worker_says(thread, stage, w)
        else:
            msg = self.customer_says(thread, stage)
        return {**msg, "tools": list(_turn.tools)}

    def log(self, **msg: Any) -> str:
        self.last_ids = getattr(self, "last_ids", []) + [super().log(**msg)]
        return self.last_ids[-1]

    def negotiate(self, initiator: str, ctx: dict[str, dict[str, Any]]) -> None:
        """Every open talk takes its turn at the same time; messages are saved as they arrive."""
        other = "customer" if initiator == "worker" else "worker"
        steps = [(1, initiator, "request"), (1, other, "reply")] + [(r, s, "reply") for r in (2, 3) for s in (initiator, other)]
        with ThreadPoolExecutor(max_workers=5) as pool:
            for self.round, side, stage in steps:
                todo = {pool.submit(self.turn, t, side, stage, ctx): t for t in self.threads if t.active}
                for done in as_completed(todo):
                    msg = done.result()
                    self.last_ids = []
                    self.send(todo[done], msg, side)
                    self.trace(self.last_ids[0], msg)

    def trace(self, message_id: str, msg: dict[str, Any]) -> None:
        run(self.db, "INSERT OR REPLACE INTO agent_trace VALUES (?,?,?)", message_id, msg.get("source", "rules"), json.dumps(msg.get("tools", [])))

    def decide(self, *args: Any) -> dict[str, Any]:
        _turn.tools, self.last_ids = [], []
        sources: list[str] = []
        real, me = self.agent, self

        def noting(*a: Any, **k: Any) -> Any:
            answer = real(*a, **k)
            sources.append("claude" if answer else "rules")
            return answer
        me.agent = noting
        out = super().decide(*args)
        me.agent = real
        if sources and self.last_ids:
            self.trace(self.last_ids[0], {"source": sources[-1], "tools": list(_turn.tools)})
        return out


class Phones:
    """Everything the two phones can do. One of these lives for as long as the server runs."""

    def __init__(self, path: str, agent: Callable[..., Any] = traced_agent, use_llm: bool | None = None, pace: float = 1.0) -> None:
        self.path, self.agent, self.pace = path, agent, pace
        self.use_llm = use_llm
        self.epoch = 0                       # goes up on reset, so old work stops
        self.seen = {"worker": 0.0, "customer": 0.0}   # when each phone last asked for news
        self.lock = threading.RLock()        # one button press at a time
        self.running_worker = False
        with self.open() as db:
            if not rows(db, "SELECT 1 FROM app_people LIMIT 1"):
                seed(db)
            elif rows(db, "SELECT 1 FROM app_jobs WHERE phase = 'talking'"):   # the server was stopped in the middle of a talk
                seed(db)

    def open(self) -> "_Open":
        return _Open(self.path)

    def ai(self) -> bool:
        return llm_available() if self.use_llm is None else self.use_llm

    def later(self, seconds: float, fn: Callable[[], Any]) -> None:
        """Play somebody who has no phone on screen, a moment later."""
        epoch = self.epoch

        def go() -> None:
            if epoch == self.epoch:
                try:
                    fn()
                except Exception:  # noqa: BLE001 - a late tap on a changed job is harmless
                    log.exception("played step failed")
        t = threading.Timer(seconds * self.pace, go)
        t.daemon = True
        t.start()

    def here(self, side: str) -> bool:
        """Is somebody holding this phone right now?"""
        return time.time() - self.seen[side] < 5

    # --- negotiations ---

    def start_job(self, job_id: str) -> None:
        """Sana's agent talks to every worker who fits."""
        epoch = self.epoch
        with self.open() as db:
            j, job = app_job(db, job_id), db.get_job(job_id)
            unfit = {job_id} if broken(db, j) else breaks_own(db, [j], self.ai()) if ME not in j["refused"] and job["job_type"] in db.get_worker(ME)["skills"] else set()
            fits = [m["worker"]["id"] for m in match_workers_for_job(db, job) if m["worker"]["id"] not in (*j["refused"], ME if unfit else "")]
            put(db, f"unfit:{job_id}", int(bool(unfit)))
            if not fits:
                patch(db, job_id, phase="none", worker_id="")
                return news(db, "customer", "none_found", job_id)
            patch(db, job_id, phase="talking", worker_id=fits[0], deal_id=None, worker_yes=0, customer_yes=0, hours=0, price=0, why=None)

        def work() -> None:
            with self.open() as db:
                neg = PhoneNegotiation(db, "job", job_id, agent=self.agent, use_llm=False)   # the post was already checked by AI
                neg.refused, neg.unfit = tuple(j["refused"]), unfit
                patch(db, job_id, run_id=neg.run_id)
                neg.execute(job_id)
                with self.lock:
                    if epoch != self.epoch:
                        return
                    deal_id = ((db.get_run(neg.run_id) or {}).get("summary") or {}).get("deal_id")
                    if app_job(db, job_id)["phase"] != "talking":        # cancelled while the agents were talking
                        return self.drop_deals(db, neg.run_id)
                    if not deal_id:
                        patch(db, job_id, phase="none", worker_id="")
                        return news(db, "customer", "none_found", job_id)
                    self.offer(db, deal_id)
        threading.Thread(target=work, daemon=True).start()

    def start_worker(self) -> str:
        """Akram's agent looks for work with every open customer."""
        epoch = self.epoch
        with self.lock, self.open() as db:
            busy = rows(db, "SELECT 1 FROM app_jobs WHERE worker_id = ? AND phase IN ('talking', 'offer')", ME)
            if self.running_worker or busy or not (db.get_worker(ME) or {}).get("agent_contact_ok"):
                return ""
            self.running_worker = True

        def work() -> None:
            try:
                with self.open() as db:
                    neg = PhoneNegotiation(db, "worker", ME, agent=self.agent, use_llm=False)
                    put(db, "worker_run", neg.run_id)
                    left = self.others(db)
                    ready = {j["job_id"] for j in left if broken(db, j)}
                    neg.unfit = ready | breaks_own(db, [j for j in left if j["job_id"] not in ready], self.ai())
                    put(db, "unfit_own", json.dumps(sorted(neg.unfit - ready)))
                    neg.execute(ME)
                    with self.lock:
                        if epoch != self.epoch:
                            return
                        for m in rows(db, "SELECT price, fair_min, job_id FROM agent_log WHERE run_id = ? AND type = 'blocked'", neg.run_id):
                            h = float(db.get_job(m["job_id"])["hours"])
                            news(db, "worker", "low_blocked", amount=round(m["price"] / h), fair=math.ceil(m["fair_min"] / h))
                        summary = (db.get_run(neg.run_id) or {}).get("summary") or {}
                        taken = rows(db, "SELECT 1 FROM app_jobs WHERE worker_id = ? AND phase = 'offer'", ME)
                        if summary.get("deal_id") and not taken:
                            self.offer(db, summary["deal_id"])
                        elif summary.get("deal_id"):
                            self.drop_deals(db, neg.run_id)
            finally:
                self.running_worker = False
        threading.Thread(target=work, daemon=True).start()
        return "started"

    def drop_deals(self, db: Database, run_id: str) -> None:
        run(db, "UPDATE deals SET status = 'cancelled' WHERE run_id = ? AND status IN ('pending', 'standby')", run_id)

    def offer(self, db: Database, deal_id: str) -> None:
        """The agents agree. Show the job to the worker."""
        deal = db.get_deal(deal_id)
        j = app_job(db, deal["job_id"])
        rate = math.ceil(deal["price"] / float(db.get_job(deal["job_id"])["hours"]))
        why = self.reasons(db, {**j, "rate": rate}) if deal["worker_id"] == ME else None
        patch(db, j["job_id"], phase="offer", worker_id=deal["worker_id"], deal_id=deal_id, run_id=deal["run_id"], rate=rate, why=why,
              worker_yes=0, customer_yes=0, hours=0, price=0)
        if deal["worker_id"] == ME:
            news(db, "worker", "best_job", j["job_id"], amount=rate)
        self.play_worker(j["job_id"], deal["worker_id"], j["guess"])
        self.later(NOTIFICATION_MINUTES * 60 / self.pace, lambda: self.expire(j["job_id"], deal_id))

    def expire(self, job_id: str, deal_id: str) -> None:
        """Nobody answered in 30 minutes, so the backup is offered."""
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if j and j["phase"] == "offer" and j["deal_id"] == deal_id:
                self.next_best(db, j, f"worker:{j['worker_id']}")

    def play_worker(self, job_id: str, wid: str, hours: float) -> None:
        def go() -> None:
            if wid == ME and self.here("worker"):
                return
            with self.open() as db:
                j = app_job(db, job_id)
            if j and j["phase"] == "offer" and j["worker_id"] == wid and not j["worker_yes"]:
                self.worker_answer(job_id, True, hours)
        self.later(7, go)

    def reasons(self, db: Database, j: dict[str, Any]) -> dict[str, Any]:
        """Why this job, compared with the other customers on Akram's list. Plain facts from the database."""
        people = {p["id"]: p for p in rows(db, "SELECT * FROM app_people")}
        stars = lambda cid: (db.get_customer(cid) or {}).get("rating") or 4   # noqa: E731
        me = db.get_worker(ME)
        km = distance_km(me, db.get_job(j["job_id"]))
        others = [o for o in self.others(db) if o["job_id"] != j["job_id"]]
        for o in others:
            o["km"] = distance_km(me, db.get_job(o["job_id"]))
        out = []
        for o in others:
            d, s, e = when(o["at"], o["guess"])
            d2, s2, e2 = when(j["at"], j["guess"])
            if broken(db, o) or o["job_id"] in json.loads(get(db, "unfit_own", "[]")):
                no = "terms"
            elif (d == d2 and s < e2 and s2 < e) or referee.find_clash(db, ME, d, s, e):
                no = "busy"
            else:
                loss = {"pay": j["rate"] - o["rate"], "far": (o["km"] - km) * 30, "stars": (stars(j["customer_id"]) - stars(o["customer_id"])) * 40}
                no = max(loss, key=lambda k: loss[k])
                if loss[no] <= 0:
                    continue
            p = people[o["customer_id"]]
            out.append({"id": o["job_id"], "customer": [p["en"], p["roman"], p["ur"]], "trade": o["trade"], "rate": o["rate"], "km": round(o["km"], 1), "no": no})
        yes = (["pay"] if all(o["rate"] < j["rate"] for o in others) else []) + (["near"] if all(o["km"] > km for o in others) else []) + ["free"]
        return {"yes": yes + (["trust"] if people[j["customer_id"]]["pays_on_time"] else []), "terms": terms_of(db)[0], "others": out}

    def others(self, db: Database) -> list[dict[str, Any]]:
        """Open jobs from the other customers."""
        return [app_job(db, r["job_id"]) for r in rows(db, "SELECT job_id FROM app_jobs WHERE phase = 'open' ORDER BY rowid")]

    # --- the customer's buttons ---

    def post(self, r: "JobRequest") -> dict[str, Any]:
        stops = unsafe_words(r.note)
        if not stops and r.note.strip():
            verdict = referee.check_job_safety(f"{TRADES[r.trade]['text']}. {r.note}", use_llm=self.ai())
            if verdict["flag"]:
                stops = unsafe_words(verdict["reason"]) or ["alone"]
        with self.lock, self.open() as db:
            if stops:
                news(db, "customer", "post_stopped")
                news(db, "worker", "unsafe_blocked")
                return {"ok": False, "by": "guardian", "reasons": stops}
            fair = QUOTES[f"{r.trade}:{','.join(a for a in ADDONS if a in r.addons)}"]["total"]
            if r.budget < fair:
                self.low(db, r.budget, fair)
                return {"ok": False, "by": "referee", "fair": fair}
            area = r.place.area or "johar"
            db.conn.execute("UPDATE customers SET address = ? WHERE id = ?", (f"{r.place.detail}, {AREAS[area][0]}".strip(", "), HER))
            put(db, "home", r.place.model_dump_json(exclude_none=False))
            job_id = add_job(db, HER, r.trade, [a for a in ADDONS if a in r.addons], r.at, TRADES[r.trade]["hours"], fair, r.budget,
                             area, r.place.detail, "talking", r.note, r.place.lat, r.place.lng)
        self.start_job(job_id)
        return {"ok": True, "jobId": job_id}

    def low(self, db: Database, amount: float, fair: float) -> None:
        news(db, "customer", "price_stopped", amount=amount, fair=fair)
        if not rows(db, "SELECT 1 FROM app_events WHERE side = 'worker' AND kind = 'low_blocked' AND amount = ?", amount):
            news(db, "worker", "low_blocked", amount=amount, fair=fair)

    def customer_answer(self, job_id: str, yes: bool, pay: str | None = None) -> None:
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if not j or j["phase"] != "offer" or not j["worker_yes"]:
                return
            if not yes:
                if j["worker_id"] == ME:
                    news(db, "worker", "other_chosen", job_id)
                return self.next_best(db, j, f"customer:{j['customer_id']}")
            if pay:
                patch(db, job_id, pay=pay)
            try:
                deals.confirm(db, j["deal_id"], f"customer:{j['customer_id']}", "yes")
            except (deals.DealError, referee.SlotClash):      # the worker's time was taken in the meantime
                return self.next_best(db, j, f"customer:{j['customer_id']}")
            patch(db, job_id, customer_yes=1, phase="booked")
            if j["worker_id"] == ME:
                news(db, "worker", "booked", job_id, amount=j["price"])
            if j["customer_id"] == HER:
                news(db, "customer", "booked", job_id, j["worker_id"], j["price"])
        self.play_day(job_id)

    def next_best(self, db: Database, j: dict[str, Any], who: str) -> None:
        """Somebody said no. Offer the backup the agent kept, or start a new talk."""
        forget(db, j["job_id"])
        refused = [*j["refused"], j["worker_id"]]
        deal = db.get_deal(j["deal_id"])
        backup = standby_for(db, deal)
        if deal["status"] == "pending":
            deals.confirm(db, j["deal_id"], who, "no")          # also promotes the backup deal
        mine = j["customer_id"] == HER
        patch(db, j["job_id"], refused=refused, phase="talking" if mine else "cancelled")
        if backup and db.get_deal(backup["id"])["status"] == "pending" and backup["worker_id"] not in (refused if mine else []):
            self.offer(db, backup["id"])
        elif mine:
            self.start_job(j["job_id"])

    def customer_cancel(self, job_id: str) -> None:
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if not j or j["phase"] in ("cancelled", "paid"):
                return
            forget(db, job_id)
            patch(db, job_id, phase="cancelled")
            db.update_job(job_id, status="cancelled")
            if j["phase"] not in ("offer", "booked"):
                return
            if j["worker_id"] == ME:
                news(db, "worker", "cancelled", job_id)
            # deals.cancel frees his time and, if his day is now short, asks his agent to look again.
            deals.cancel(db, j["deal_id"], f"customer:{j['customer_id']}", "cancelled in the app",
                         replan=lambda wid: self.start_worker() if wid == ME else "")
            self.drop_deals(db, j["run_id"])

    def customer_pay(self, job_id: str, pay: str | None) -> None:
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if not j or j["phase"] != "finished":
                return
            pay = pay or j["pay"]
            patch(db, job_id, pay=pay, customer_paid=1, money_missing=0)
            if pay != "cash":
                self.paid(db, j)
        if pay == "cash" and (j["worker_id"] != ME or not self.here("worker")):
            self.later(2, lambda: self.got_cash(job_id, True))

    def paid(self, db: Database, j: dict[str, Any]) -> None:
        patch(db, j["job_id"], phase="paid", money_missing=0)
        run(db, "UPDATE workers SET jobs_done = jobs_done + 1 WHERE id = ?", j["worker_id"])
        if j["worker_id"] == ME:
            news(db, "worker", "paid", j["job_id"], amount=j["price"])
        if j["worker_id"] != ME or not self.here("worker"):
            self.later(3.5, lambda: self.rate_customer(j["job_id"], 5))
        if j["customer_id"] != HER or not self.here("customer"):
            self.later(2.5, lambda: self.review(j["job_id"], 5))

    def review(self, job_id: str, stars: int) -> None:
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if not j or j["stars"]:
                return
            patch(db, job_id, stars=stars)
            run(db, "UPDATE workers SET rating = round((rating * (jobs_done - 1) + ?) / jobs_done, 1) WHERE id = ? AND jobs_done > 0", stars, j["worker_id"])
            if j["worker_id"] == ME:
                news(db, "worker", "review", job_id, amount=stars)

    # --- the worker's buttons ---

    def worker_answer(self, job_id: str, yes: bool, hours: float | None = None) -> None:
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if not j or j["phase"] != "offer" or j["worker_yes"]:
                return
            mine = j["customer_id"] == HER
            if not yes:
                if mine:
                    news(db, "customer", "worker_no", job_id, j["worker_id"])
                return self.next_best(db, j, f"worker:{j['worker_id']}")
            job, worker = db.get_job(job_id), db.get_worker(j["worker_id"])
            h = max(float(hours or j["guess"]), 2)                # every job pays for at least two hours
            date, start, end = when(j["at"], h)
            db.update_job(job_id, hours=h, end_time=end)
            price = max(j["rate"] * h, referee.job_fair_min({**job, "hours": h}, worker))
            db.update_deal(j["deal_id"], price=price, hours=h, end_time=end)
            deals.confirm(db, j["deal_id"], f"worker:{j['worker_id']}", "yes")
            patch(db, job_id, worker_yes=1, hours=h, price=price)
            if mine:
                news(db, "customer", "worker_found", job_id, j["worker_id"], price)
        if not mine or not self.here("customer"):
            self.later(2.2, lambda: self.customer_answer(job_id, True))

    def worker_cancel(self, job_id: str) -> None:
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if not j or j["phase"] != "booked":
                return
            forget(db, job_id)
            deals.cancel(db, j["deal_id"], f"worker:{j['worker_id']}", "cannot go")
            if j["customer_id"] != HER:
                return patch(db, job_id, phase="cancelled")
            patch(db, job_id, refused=[*j["refused"], j["worker_id"]])
            news(db, "customer", "worker_cancelled", job_id, j["worker_id"])
        self.start_job(job_id)

    def step(self, job_id: str, before: str, after: str, kind: str) -> None:
        """Arrived, then finished."""
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if not j or j["phase"] != before:
                return
            patch(db, job_id, phase=after)
            if j["customer_id"] == HER:
                news(db, "customer", kind, job_id, j["worker_id"], j["price"] if kind == "finished" else None)
        if after == "finished" and (j["customer_id"] != HER or not self.here("customer")):
            self.later(2.2, lambda: self.customer_pay(job_id, None))
        self.play_day(job_id)

    def got_cash(self, job_id: str, yes: bool) -> None:
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if not j or j["phase"] != "finished":
                return
            if yes:
                self.paid(db, j)
            else:
                patch(db, job_id, money_missing=1, customer_paid=0)

    def rate_customer(self, job_id: str, stars: int) -> None:
        with self.lock, self.open() as db:
            j = app_job(db, job_id)
            if not j or j["customer_stars"]:
                return
            patch(db, job_id, customer_stars=stars)
            c, p = db.get_customer(j["customer_id"]), rows(db, "SELECT * FROM app_people WHERE id = ?", j["customer_id"])[0]
            run(db, "UPDATE customers SET rating = ? WHERE id = ?", round((c["rating"] * p["ratings"] + stars) / (p["ratings"] + 1), 1), c["id"])
            run(db, "UPDATE app_people SET ratings = ratings + 1, jobs = jobs + 1 WHERE id = ?", c["id"])
            if j["customer_id"] == HER:
                news(db, "customer", "got_rated", job_id, j["worker_id"], stars)

    def available(self, yes: bool) -> None:
        with self.lock, self.open() as db:
            db.update_worker(ME, agent_contact_ok=int(yes))
        if yes:
            self.start_worker()

    def set_terms(self, terms: list[str], own: list[str]) -> None:
        with self.lock, self.open() as db:
            run(db, "DELETE FROM worker_terms WHERE worker_id = ?", ME)
            for t in dict.fromkeys(terms):
                if t in TERMS:
                    run(db, "INSERT INTO worker_terms VALUES (?, ?, NULL)", ME, t)
            for words in own[:3]:
                run(db, "INSERT INTO worker_terms VALUES (?, NULL, ?)", ME, words.strip()[:200])
            put(db, "unfit_own", "[]")

    # --- the demo's own buttons ---

    def play_day(self, job_id: str) -> None:
        """On the work day, play a worker who has no phone on screen."""
        with self.open() as db:
            j = app_job(db, job_id)
            due = j and now(db) >= j["at"] - 15 * 60000
        if not due or (j["worker_id"] == ME and self.here("worker")):
            return
        if j["phase"] == "booked":
            self.later(2.5, lambda: self.step(job_id, "booked", "working", "arrived"))
        elif j["phase"] == "working":
            self.later(4, lambda: self.step(job_id, "working", "finished", "finished"))

    def jump(self, job_id: str | None) -> None:
        with self.lock, self.open() as db:
            t = now(db)
            ready = [app_job(db, r["job_id"]) for r in rows(db, "SELECT job_id FROM app_jobs WHERE phase = 'booked' AND at > ?", t)]
            ready = [j for j in ready if not job_id or j["job_id"] == job_id]
            if not ready:
                return
            j = min(ready, key=lambda x: (x["customer_id"] != HER, x["at"]))
            put(db, "skip", int(float(get(db, "skip"))) + j["at"] - 10 * 60000 - t)
            run(db, "UPDATE app_jobs SET phase = 'paid', customer_paid = 1, stars = 5 WHERE phase = 'booked' AND job_id = ? AND at + hours * 3600000 < ?",
                get(db, "first_job"), j["at"])
        self.play_day(j["job_id"])

    def reset(self) -> None:
        with self.lock, self.open() as db:
            self.epoch += 1
            seed(db)
            self.running_worker = False

    # --- what the phones see ---

    def state(self, only: str = "") -> dict[str, Any]:
        """``only="worker"`` is a worker's own device: it never gets the customer's limit, her address before booking, or her agent's messages."""
        with self.open() as db:
            terms, own_terms = terms_of(db)
            people = {p["id"]: p for p in rows(db, "SELECT * FROM app_people")}
            workers = {w["id"]: w for w in db.list_workers()}
            customers = {c["id"]: c for c in db.list_customers()}
            triple = lambda i: [people[i]["en"], people[i]["roman"], people[i]["ur"]]   # noqa: E731
            me = workers[ME]
            jobs = []
            shown = [app_job(db, r["job_id"]) for r in rows(db, "SELECT job_id FROM app_jobs WHERE phase != 'open' ORDER BY rowid")]
            for j in shown:
                job, w = db.get_job(j["job_id"]), workers.get(j["worker_id"])
                mine = j["customer_id"] == HER
                jobs.append({
                    "id": j["job_id"], "trade": j["trade"], "at": j["at"], "guess": j["guess"], "hours": j["hours"], "addons": j["addons"],
                    "place": {"area": j["area"], "detail": j["detail"] if (mine and only != "worker") or j["phase"] not in ("offer", "talking", "none") else ""},
                    "km": round(distance_km(w, job), 1) if w else 0, "customer": triple(j["customer_id"]), "budget": j["budget"] if mine and only != "worker" else j["rate"],
                    "fair": j["fair"], "rate": j["rate"], "price": j["price"], "phase": j["phase"], "workerId": j["worker_id"], "refused": j["refused"],
                    "topics": self.topics(people[j["customer_id"]], bool(terms) and j["worker_id"] == ME), "bids": self.bids(db, j, j["worker_id"]) if j["run_id"] else [], "shown": 0,
                    "scouts": self.scouts(db, j, workers) if mine and j["phase"] in ("talking", "offer", "none") else [], "why": j["why"],
                    "workerYes": bool(j["worker_yes"]), "customerYes": bool(j["customer_yes"]), "pay": j["pay"], "customerPaid": bool(j["customer_paid"]),
                    "moneyMissing": bool(j["money_missing"]), "stars": j["stars"], "customerStars": j["customer_stars"], "repeat": j["repeat"], "mine": mine,
                })
            feed = lambda side: [   # noqa: E731
                {k: v for k, v in {"id": f"e{e['id']}", "at": e["at"], "kind": e["kind"], "jobId": e["job_id"], "workerId": e["worker_id"],
                                   "amount": e["amount"], "fair": e["fair"]}.items() if v is not None}
                for e in rows(db, "SELECT * FROM app_events WHERE side = ? ORDER BY at DESC, id DESC LIMIT 20", side)]
            home = json.loads(get(db, "home", '{"area": "johar", "detail": "House 12, Block G"}'))
            sana = customers[HER]
            return {
                "home": {k: v for k, v in home.items() if v is not None or k == "area"} if only != "worker" else {"area": None, "detail": ""}, "skip": int(float(get(db, "skip"))), "online": True,
                "me": {"verified": bool(me["verified"]), "target": me["daily_target"], "trade": "paint", "available": bool(me["agent_contact_ok"]),
                       "isNew": False, "jobsDone": me["jobs_done"], "terms": terms, "ownTerms": own_terms},
                "customers": {people[i]["en"]: {"rating": c["rating"] or None, "ratings": people[i]["ratings"], "jobs": people[i]["jobs"],
                                                "paysOnTime": bool(people[i]["pays_on_time"]), "look": people[i]["look"]} for i, c in customers.items()},
                "jobs": jobs, "talks": self.talks(db, shown, people, me),
                "nearby": [{"workerId": i, "rate": rows(db, "SELECT ask_per_hour a FROM worker_rates WHERE worker_id = ? AND trade = ?", i, t)[0]["a"]}
                           for i, t in ((ME, "paint"), ("yousaf", "tap"), ("bilal", "electric"))],
                "workerFeed": feed("worker"), "customerFeed": feed("customer"),
                "server": {"epoch": self.epoch, "ai": self.ai(), "log": [] if only else self.log_lines(db), "quotes": QUOTES,
                           "workers": [{"id": i, "km": round(distance_km(w, sana), 1), "rating": w["rating"], "jobsDone": w["jobs_done"]} for i, w in workers.items()]},
            }

    @staticmethod
    def topics(customer: dict[str, Any], terms: bool) -> list[str]:
        """What code checks before the agents talk about money."""
        return ["time", "place", "work"] + (["terms"] if terms else []) + (["trust"] if customer["pays_on_time"] and customer["ratings"] else [])

    @staticmethod
    def bids(db: Database, j: dict[str, Any], worker_id: str) -> list[dict[str, Any]]:
        """The prices the two agents really named, for one hour."""
        out: list[dict[str, Any]] = []
        said = rows(db, 'SELECT "from" f, "to" t, type, price, hours FROM agent_log WHERE run_id = ? AND job_id = ? ORDER BY rowid', j["run_id"], j["job_id"])
        for m in said:
            if f"worker:{worker_id}" not in (m["f"], m["t"]) or not m["price"]:
                continue
            price = math.ceil(m["price"] / (m["hours"] or j["guess"]))
            if m["f"] == "referee" and m["type"] == "decision" and m["t"].startswith("worker"):   # settled in the middle: both take it
                out += [{"who": "customer", "price": price}, {"who": "worker", "price": price}]
            elif m["type"] in ("work_request", "job_request", "offer", "counter", "accept") and m["f"] != "referee":
                who = m["f"].split(":")[0]
                before = next((b["price"] for b in reversed(out) if b["who"] == who), None)
                if m["type"] == "accept" or (price != before and not (out and out[-1]["price"] == price)):
                    out.append({"who": who, "price": price})
        return out

    def scouts(self, db: Database, j: dict[str, Any], workers: dict[str, Any]) -> list[dict[str, Any]]:
        """Every worker Sana's agent is weighing up."""
        kind = TRADES[j["trade"]]["type"]
        date, start, end = when(j["at"], j["guess"])
        out = []
        for i, w in workers.items():
            if kind not in w["skills"]:
                continue
            said = [b["price"] for b in self.bids(db, j, i) if b["who"] == "worker"] if j["run_id"] else []
            row: dict[str, Any] = {"workerId": i, "status": "talking" if j["run_id"] else "waiting"}
            if said:
                row["rate"] = said[-1]
            if i in j["refused"]:
                row = {"workerId": i, "status": "no", "no": "refused"}
            elif not w["agent_contact_ok"] or (referee.find_clash(db, i, date, start, end)):
                row = {"workerId": i, "status": "no", "no": "busy"}
            elif i == ME and get(db, f"unfit:{j['job_id']}") == "1":
                row = {"workerId": i, "status": "no", "no": "terms"}
            elif j["phase"] != "talking":
                row["status"] = "best" if i == j["worker_id"] else "no"
            out.append(row)
        return sorted(out, key=lambda r: (r["workerId"] != j["worker_id"], r.get("no") is not None, -workers[r["workerId"]]["rating"]))

    def talks(self, db: Database, jobs: list[dict[str, Any]], people: dict[str, Any], me: dict[str, Any]) -> list[dict[str, Any]]:
        """The customers on Akram's list, with what the agents have said so far."""
        run_id = get(db, "worker_run", "")
        contacted = {m["job_id"] for m in rows(db, "SELECT DISTINCT job_id FROM agent_log WHERE run_id = ? AND job_id IS NOT NULL", run_id)}
        low = {m["job_id"] for m in rows(db, "SELECT job_id FROM agent_log WHERE run_id = ? AND type = 'blocked'", run_id)}
        out = []
        terms, _ = terms_of(db)
        own_bad = json.loads(get(db, "unfit_own", "[]"))
        live = [j for j in jobs if j["worker_id"] == ME and j["phase"] == "offer" or
                (j["phase"] == "talking" and j["run_id"] and self.bids(db, j, ME))]
        for j in live + self.others(db):
            here = j["phase"] == "open"
            job, p = db.get_job(j["job_id"]), people[j["customer_id"]]
            bids = self.bids(db, {**j, "run_id": run_id}, ME) if here and run_id else self.bids(db, j, ME) if j["run_id"] else []
            status = ("agreed" if j["phase"] == "offer" else "talking") if not here else \
                "low" if j["job_id"] in low else "talking" if self.running_worker and j["job_id"] in contacted else "waiting"
            out.append({"id": j["job_id"], "customer": [p["en"], p["roman"], p["ur"]], "trade": j["trade"], "status": status, "at": j["at"], "guess": j["guess"],
                        "place": {"area": j["area"], "detail": ""}, "km": round(distance_km(me, job), 1), "addons": j["addons"], "rate": j["rate"],
                        "topics": self.topics(p, bool(terms)), "bids": bids, "top": False})
            no = (broken(db, j) or ("terms" if j["job_id"] in own_bad else None)) if here else None
            if no:
                out[-1]["breaks"] = no
        stars = {people[c["id"]]["en"]: c["rating"] or 4 for c in db.list_customers()}
        weigh = lambda t: 2 if t in terms else 1   # noqa: E731
        best = next((x for x in out if x["status"] == "agreed"), None) or \
            max((x for x in out if x["status"] != "low" and "breaks" not in x and x["id"] not in [j["job_id"] for j in live]),
                key=lambda x: x["rate"] * weigh("pay") - x["km"] * 30 * weigh("near") + stars[x["customer"][0]] * 40 * weigh("stars"), default=None)
        if best:
            best["top"] = True
        # The home screen shows two: the live talk or the top pick first, then the most telling of the rest.
        ids = [j["job_id"] for j in live]
        return sorted(out, key=lambda x: (x["id"] not in ids, not x["top"], x["status"] != "low", "breaks" not in x))[:4]

    @staticmethod
    def log_lines(db: Database) -> list[dict[str, Any]]:
        """What the agents really wrote in the newest negotiation, for the judges' panel."""
        last = rows(db, "SELECT run_id FROM runs ORDER BY rowid DESC LIMIT 1")
        if not last:
            return []
        out = []
        for m in rows(db, 'SELECT l.id, l."from" f, l."to" t, l.type, l.price, l.text, l.round, l.status, a.source, a.tools FROM agent_log l '
                          "LEFT JOIN agent_trace a ON a.message_id = l.id WHERE l.run_id = ? ORDER BY l.rowid", last[0]["run_id"]):
            if m["type"] in ("system", "ask_human") or (m["t"] == "referee") or (m["f"] == "referee" and m["type"] == "decision" and m["t"].startswith("customer")):
                continue
            out.append({"id": m["id"], "from": m["f"], "to": m["t"], "type": m["type"], "price": m["price"], "text": m["text"], "round": m["round"],
                        "source": m["source"], "tools": json.loads(m["tools"] or "[]")})
        return out


class _Open:
    """``with phones.open() as db`` : one connection, always closed."""

    def __init__(self, path: str) -> None:
        self.path = path

    def __enter__(self) -> Database:
        self.db = Database(self.path)
        self.db.init_schema()
        self.db.conn.executescript(SCHEMA)
        return self.db

    def __exit__(self, *_: Any) -> None:
        self.db.close()


# --- safety words and talking to your own agent -----------------------------------------------


def unsafe_words(note: str) -> list[str]:
    """The Guardian's quick check, in English, Roman Urdu and Urdu. AI reads the note after this."""
    import re
    n = note.lower()
    alone = bool(re.search(r"\bakel|\balone\b|اکیل", n))
    out = ["alone"] if alone else []
    if re.search(r"\bnight\b|\braat\b|\bmidnight\b|رات", n) and alone:
        out.append("night")
    if re.search(r"\blater\b|\bbaad\b|\budhaa?r\b|بعد میں|ادھار|deferred", n):
        out.append("later")
    return out


ASK_PROMPT = """You are the ear of a job app in Lahore. A person talks to their own agent in English, Urdu or Roman Urdu.
Work out what they want and reply with ONLY a JSON object.
If who is "customer", kind is one of: "draft" (they need work done), "status" (what is happening with my job), "unclear".
For "draft" also give: "trade" (one of paint, tap, electric, labour, brick, wood; tap is plumbing, labour is loading or shifting),
"addons" (list from ladder, tools, heavy, rubbish; only if they said so), "date" (YYYY-MM-DD), "time" (HH:MM, 24 hour).
If they give no day, use tomorrow. If they give no time, use 14:00. If no trade fits, use "unclear".
If who is "worker", kind is one of: "earned" (how much money), "best" (any good job), "off" (no work tomorrow), "on" (wants work),
"target" (sets a daily goal; also give "amount"), "terms" (wants to see or change his conditions), "rating", "unclear"."""


def understand(who: str, words: str, at: int) -> dict[str, Any] | None:
    t = datetime.fromtimestamp(at / 1000)
    a = ask_claude_json(ASK_PROMPT, f"who: {who}\nnow: {t:%A %Y-%m-%d %H:%M}\nwords: {words[:300]}", max_tokens=300)
    if not a or not isinstance(a.get("kind"), str):
        return None
    if a["kind"] == "draft":
        if a.get("trade") not in TRADES:
            return None
        try:
            day = int(datetime.fromisoformat(f"{a.get('date')}T{a.get('time')}").timestamp() * 1000)
        except ValueError:
            return None
        if day <= at:
            return None
        return {"kind": "draft", "trade": a["trade"], "addons": [x for x in ADDONS if x in (a.get("addons") or [])], "at": day,
                "note": words if unsafe_words(words) else ""}
    if a["kind"] == "target":
        try:
            amount = int(a.get("amount"))
        except (TypeError, ValueError):
            return None
        return {"kind": "target", "amount": amount} if 500 <= amount <= 10000 else None
    return {"kind": a["kind"]} if a["kind"] in ("status", "rating", "terms", "unclear", "earned", "best", "off", "on") else None


HEAR_PROMPT = """A daily-wage worker in Lahore tells his agent his conditions for work, in English, Urdu, Hindi script or Roman Urdu.
Match what he says to these ready conditions:
light (no heavy work), pay (wants better pay), near (only work close to home), short (only short jobs), day (home before dark),
cash (paid the same day), stars (only good, respectful customers), friday (no work on Fridays).
Reply with ONLY a JSON object {"add": [conditions he wants], "remove": [conditions he no longer wants], "own": true or false}.
\"own\" is true only when he clearly gives a condition that fits none of the ready ones. If it is not about conditions, give empty lists and false."""


def hear_terms(words: str) -> dict[str, Any] | None:
    """AI turns the worker's words into conditions. None means AI did not answer, so the app listens for a few words itself."""
    a = ask_claude_json(HEAR_PROMPT, words[:300], max_tokens=200)
    if not isinstance(a, dict) or not isinstance(a.get("add"), list):
        return None
    add = [t for t in TERMS if t in a["add"]]
    out: dict[str, Any] = {"add": add, "remove": [t for t in TERMS if t in (a.get("remove") or []) and t not in add]}
    return {**out, "own": words.strip()[:200]} if a.get("own") is True else out


# --- routes -----------------------------------------------------------------------------------


class PlaceIn(BaseModel):
    area: str | None = None
    detail: str = Field("", max_length=200)
    lat: float | None = None
    lng: float | None = None


class JobRequest(BaseModel):
    trade: str
    addons: list[str] = []
    at: int
    place: PlaceIn
    budget: float = Field(ge=0, le=10000)
    note: str = Field("", max_length=300)


class Act(BaseModel):
    """One button press."""
    do: str
    job: str | None = None
    yes: bool = True
    hours: float | None = Field(None, gt=0, le=12)
    stars: int = Field(5, ge=1, le=5)
    pay: str | None = None
    amount: float | None = None
    fair: float | None = None
    every: str | None = None


class Terms(BaseModel):
    terms: list[str] = Field([], max_length=8)
    own: list[str] = Field([], max_length=3)


class Heard(BaseModel):
    words: str = Field(max_length=300)


class Ask(BaseModel):
    who: str
    words: str = Field(max_length=300)
    at: int


def connect(app: Any, phones: Phones) -> Any:
    """Add the phone app's page and routes to the API."""

    @app.get("/app/state")
    def app_state(worker: int = 0, customer: int = 0) -> dict[str, Any]:
        for side, on in (("worker", worker), ("customer", customer)):
            if on:
                phones.seen[side] = time.time()
        return phones.state("worker" if worker and not customer else "customer" if customer and not worker else "")

    @app.post("/app/job")
    def app_post(r: JobRequest) -> dict[str, Any]:
        if r.trade not in TRADES or (r.place.area and r.place.area not in AREAS):
            raise HTTPException(422, "unknown trade or area")
        return phones.post(r)

    @app.post("/app/act")
    def app_act(a: Act) -> dict[str, bool]:
        todo: dict[str, Callable[[], Any]] = {
            "customerAnswer": lambda: phones.customer_answer(a.job, a.yes, a.pay), "customerCancel": lambda: phones.customer_cancel(a.job),
            "customerPay": lambda: phones.customer_pay(a.job, a.pay), "review": lambda: phones.review(a.job, a.stars),
            "workerAnswer": lambda: phones.worker_answer(a.job, a.yes, a.hours), "workerCancel": lambda: phones.worker_cancel(a.job),
            "workerArrived": lambda: phones.step(a.job, "booked", "working", "arrived"),
            "workerFinished": lambda: phones.step(a.job, "working", "finished", "finished"),
            "rateCustomer": lambda: phones.rate_customer(a.job, a.stars), "workerGotCash": lambda: phones.got_cash(a.job, a.yes),
            "setAvailable": lambda: phones.available(a.yes), "jump": lambda: phones.jump(a.job), "reset": phones.reset,
        }
        if a.do in todo:
            todo[a.do]()
            return {"ok": True}
        with phones.lock, phones.open() as db:
            if a.do == "lowOffer" and a.amount and a.fair:
                phones.low(db, a.amount, a.fair)
            elif a.do == "repeat" and a.every in ("no", "week", "month"):
                patch(db, a.job, repeat=a.every)
            elif a.do == "target" and a.amount:
                db.update_worker(ME, daily_target=a.amount)
            else:
                raise HTTPException(422, f"unknown action {a.do}")
        return {"ok": True}

    @app.post("/app/terms")
    def app_terms(r: Terms) -> dict[str, bool]:
        phones.set_terms(r.terms, r.own)
        return {"ok": True}

    @app.post("/app/hear")
    def app_hear(r: Heard) -> dict[str, Any] | None:
        return hear_terms(r.words) if phones.ai() else None

    @app.post("/app/ask")
    def app_ask(a: Ask) -> dict[str, Any] | None:
        return understand(a.who, a.words, a.at) if phones.ai() else None

    @app.post("/app/photo")
    async def app_photo(image: UploadFile = File(...)) -> dict[str, Any]:
        """A real photo, read by AI. ``trade: null`` means "not sure, ask the customer"."""
        from fastapi.concurrency import run_in_threadpool
        data = await image.read()
        d = await run_in_threadpool(lambda: scope_job(data) if phones.ai() else {"category": "other", "hardship": []})
        trade = {"plumbing": "tap", "electrical": "electric", "painting": "paint", "loading": "labour", "construction": "brick",
                 "carpentry": "wood"}.get(d["category"])
        return {"trade": trade, "addons": [a for a, h in HARD.items() if h in d["hardship"]]}

    @app.get("/app", include_in_schema=False)
    def app_short() -> RedirectResponse:
        return RedirectResponse("/app/")

    @app.get("/app/", include_in_schema=False)
    def app_page() -> FileResponse:
        return FileResponse(PAGE, media_type="text/html", headers={"Cache-Control": "no-store"})

    return app


# The live screen keeps its own database, so its "Reset demo" never touches the phones.
app = connect(create_app(), Phones(DB_PATH))
