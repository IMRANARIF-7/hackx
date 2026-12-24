"""The negotiation engine: runs one A2A negotiation end to end.

``run_negotiation("worker", worker_id)`` fills a worker's free slot by
asking matching customers' agents for work. ``run_negotiation("job",
job_id)`` sends a customer's job to matching workers' agents. Both run
at most three rounds, let the referee check every price, settle open
deal zones, ask the initiating agent for a decision, create a pending
and a standby deal, and notify both humans. Every step is a row in
agent_log.

CLI::

    python -m agents.engine --demo worker
    python -m agents.engine --demo job
"""

from __future__ import annotations

import argparse
import json
import logging
import time
import traceback
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

from agents import referee
from agents.customer_agent import customer_turn
from agents.llm import llm_available, run_agent
from agents.worker_agent import worker_turn
from backend.db import Database, get_db, now_iso
from backend.matching import end_time_of, match_jobs_for_worker, match_workers_for_job
from backend.seed import demo_dates, reset

log = logging.getLogger(__name__)

MAX_ROUNDS = 3
NOTIFICATION_MINUTES = 30
PRICED_TYPES = {"work_request", "job_request", "offer", "counter", "accept"}

AgentFn = Callable[..., dict[str, Any] | None]


# --- helpers ------------------------------------------------------------------


def date_label(date: str | None) -> str:
    """'today', 'tomorrow' or the ISO date."""
    today, tomorrow = demo_dates()
    return {today: "today", tomorrow: "tomorrow"}.get(date or "", date or "")


def expiry_iso(minutes: int = NOTIFICATION_MINUTES) -> str:
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat(timespec="seconds")


@dataclass
class Thread:
    """One negotiation thread between a worker and a job."""

    job: dict[str, Any]
    customer: dict[str, Any]
    worker: dict[str, Any]
    distance_km: float
    fair_min: int
    teaches_trade: bool
    messages: list[dict[str, Any]] = field(default_factory=list)
    last_price: float | None = None
    last_from: str | None = None
    agreed_price: float | None = None
    status: str = "open"            # open | accepted | settled | dead
    note: str = ""

    @property
    def job_id(self) -> str:
        return self.job["id"]

    @property
    def worker_id(self) -> str:
        return self.worker["id"]

    @property
    def active(self) -> bool:
        return self.status == "open"

    def worker_option(self) -> dict[str, Any]:
        return {
            "job_id": self.job_id, "customer_id": self.customer["id"], "customer_name": self.customer["name"],
            "description": self.job["description"], "job_type": self.job["job_type"], "area": self.job["area"],
            "distance_km": self.distance_km, "hours": self.job["hours"], "date": self.job["date"],
            "start_time": self.job["start_time"], "end_time": end_time_of(self.job),
            "skill_level": self.job["skill_level"], "hardship": self.job.get("hardship") or [],
            "fair_min": self.fair_min, "teaches_trade": self.teaches_trade,
            "last_price": self.price_from("customer"), "last_from": self.last_from,
            "agreed_price": self.agreed_price, "status": self.status,
        }

    def price_from(self, side: str) -> float | None:
        """The latest price if it came from ``side``, else None (nothing on the table)."""
        return self.last_price if self.last_from == side else None

    def customer_option(self) -> dict[str, Any]:
        w = self.worker
        return {
            "option_id": w["id"], "worker_id": w["id"], "worker_name": w["name"], "skill_level": w["skill_level"],
            "skills": w.get("skills") or [], "rating": w.get("rating"), "jobs_done": w.get("jobs_done"),
            "verified": w.get("verified"), "area": w["area"], "distance_km": self.distance_km,
            "transport": w.get("transport"), "fair_min": self.fair_min,
            "last_price": self.price_from("worker"), "last_from": self.last_from,
            "agreed_price": self.agreed_price, "status": self.status,
        }


class Negotiation:
    """State and steps of one run. Use ``run_negotiation`` from outside."""

    def __init__(self, db: Database, mode: str, initiator: str, agent: AgentFn = run_agent,
                 use_llm: bool | None = None) -> None:
        if mode not in ("worker", "job"):
            raise ValueError("mode must be 'worker' or 'job'")
        self.db = db
        self.mode = mode
        self.agent = agent
        self.use_llm = llm_available() if use_llm is None else use_llm
        self.run_id = db.insert_run("worker_initiated" if mode == "worker" else "customer_initiated",
                                    initiator=initiator)
        self.threads: list[Thread] = []
        self.round = 0

    # --- logging ----------------------------------------------------------------

    def log(self, **msg: Any) -> str:
        return self.db.log_message({"run_id": self.run_id, "round": self.round, **msg})

    def system(self, to: str, text: str, job_id: str | None = None, sender: str = "platform", **extra: Any) -> None:
        self.log(**{"from": sender, "to": to, "type": "system", "text": text, "job_id": job_id, **extra})

    # --- the referee gate ---------------------------------------------------------

    def send(self, thread: Thread, msg: dict[str, Any], side: str) -> bool:
        """Log an agent message, letting the referee check any price first.

        Returns True when the other side received it.
        """
        sender = f"worker:{thread.worker_id}" if side == "worker" else f"customer:{thread.customer['id']}"
        recipient = f"customer:{thread.customer['id']}" if side == "worker" else f"worker:{thread.worker_id}"
        row = {
            "from": sender, "to": recipient, "type": msg["type"], "job_id": thread.job_id,
            "hours": float(thread.job["hours"]), "price": msg.get("price"), "fair_min": thread.fair_min,
            "text": msg.get("text") or "",
        }
        price = msg.get("price")
        if msg["type"] in PRICED_TYPES and price is not None:
            verdict = referee.check_offer(price, thread.job, thread.worker, self.db)
            if verdict["status"] == "blocked":
                self.log(**{**row, "to": "referee", "status": "blocked"})
                note = f"Blocked {msg['type']} of Rs {price:.0f} on {thread.job_id}: {verdict['reason']}."
                self.log(**{"from": "referee", "to": sender, "type": "blocked", "job_id": thread.job_id,
                            "hours": float(thread.job["hours"]), "price": price, "fair_min": thread.fair_min,
                            "status": "blocked", "text": note})
                thread.messages.append({"round": self.round, "from": "referee", "type": "blocked",
                                        "price": price, "text": note})
                return False

        self.log(**{**row, "status": "passed"})
        thread.messages.append({"round": self.round, "from": sender, "type": msg["type"],
                                "price": price, "text": row["text"]})

        if msg["type"] in PRICED_TYPES and price is not None:
            thread.last_price, thread.last_from = float(price), side
            if msg["type"] == "accept":
                thread.agreed_price, thread.status = float(price), "accepted"
        elif msg["type"] == "decline":
            if referee.deal_zone(thread.worker, thread.job) is None:
                self.kill(thread, "declined and no deal zone")
        return True

    def kill(self, thread: Thread, why: str) -> None:
        """End a thread with no deal and tell both sides how to close the gap."""
        thread.status, thread.note = "dead", why
        advice = referee.gap_advice(thread.worker, thread.job) or "No price works for both sides."
        text = f"No deal on {thread.job_id} ({why}). {advice}."
        self.system(f"worker:{thread.worker_id}", text, thread.job_id, sender="referee")
        self.system(f"customer:{thread.customer['id']}", text, thread.job_id, sender="referee")

    # --- building threads -----------------------------------------------------------

    def make_thread(self, job: dict[str, Any], customer: dict[str, Any], worker: dict[str, Any],
                    distance: float, teaches: bool) -> Thread | None:
        """Create a thread unless the referee rules the job out up front."""
        fair = referee.job_fair_min(job, worker)
        thread = Thread(job=job, customer=customer, worker=worker, distance_km=distance,
                        fair_min=fair, teaches_trade=teaches)
        verdict = referee.check_offer(float(job["offer"]), job, worker, self.db)
        if verdict["status"] == "blocked":
            self.log(**{"from": "referee", "to": f"customer:{customer['id']}", "type": "blocked",
                        "job_id": job["id"], "hours": float(job["hours"]), "price": float(job["offer"]),
                        "fair_min": fair, "status": "blocked",
                        "text": f"Opening offer of Rs {job['offer']:.0f} on {job['id']}: {verdict['reason']}."})
            if referee.deal_zone(worker, job) is None:
                self.kill(thread, "offer and max are below what is fair or possible")
                return thread
        return thread

    def worker_context(self, worker: dict[str, Any], slot: dict[str, Any] | None) -> dict[str, Any]:
        date = (slot or {}).get("date")
        earned = self.db.worker_confirmed_total(worker["id"], date)
        return {**worker, "earned_today": earned,
                "gap_to_target": max(float(worker.get("daily_target") or 0) - earned, 0), "free_slot": slot}

    # --- turns ------------------------------------------------------------------------

    def worker_says(self, thread: Thread, stage: str, worker_ctx: dict[str, Any]) -> dict[str, Any]:
        return worker_turn(worker_ctx, thread.messages, [thread.worker_option()], stage=stage, agent=self.agent)

    def customer_says(self, thread: Thread, stage: str) -> dict[str, Any]:
        return customer_turn(thread.customer, thread.job, thread.messages, [thread.customer_option()],
                             stage=stage, agent=self.agent)

    def negotiate(self, initiator: str, worker_ctx_by_id: dict[str, dict[str, Any]]) -> None:
        """Round 1: request + reply. Rounds 2..3: initiator then responder."""
        responder = "customer" if initiator == "worker" else "worker"

        def speak(thread: Thread, side: str, stage: str) -> None:
            if side == "worker":
                msg = self.worker_says(thread, stage, worker_ctx_by_id[thread.worker_id])
            else:
                msg = self.customer_says(thread, stage)
            self.send(thread, msg, side)

        self.round = 1
        for t in self.threads:
            if t.active:
                speak(t, initiator, "request")
        for t in self.threads:
            if t.active:
                speak(t, responder, "reply")
        for self.round in range(2, MAX_ROUNDS + 1):
            for t in self.threads:
                if t.active:
                    speak(t, initiator, "reply")
                if t.active:
                    speak(t, responder, "reply")

    def settle_open_threads(self) -> None:
        """After the last round: settle any live deal zone, kill the rest."""
        for t in self.threads:
            if not t.active:
                continue
            zone = referee.deal_zone(t.worker, t.job)
            if zone is None:
                self.kill(t, "no deal zone after 3 rounds")
                continue
            price = referee.settle(*zone)
            t.agreed_price, t.status = float(price), "settled"
            text = f"Referee settled {t.job_id} at Rs {price} (middle of the deal zone, rounded up to 10)."
            for to in (f"worker:{t.worker_id}", f"customer:{t.customer['id']}"):
                self.log(**{"from": "referee", "to": to, "type": "decision", "job_id": t.job_id,
                            "hours": float(t.job["hours"]), "price": float(price), "fair_min": t.fair_min,
                            "text": text})

    # --- deals and notifications ------------------------------------------------------

    def create_deal(self, thread: Thread, status: str) -> str:
        return self.db.insert_deal({
            "run_id": self.run_id, "job_id": thread.job_id, "worker_id": thread.worker_id,
            "customer_id": thread.customer["id"], "price": thread.agreed_price, "hours": float(thread.job["hours"]),
            "fair_min": thread.fair_min, "date": thread.job["date"], "start_time": thread.job["start_time"],
            "end_time": end_time_of(thread.job), "status": status,
        })

    def notify(self, thread: Thread, deal_id: str) -> None:
        """Ask both humans for the final yes (rule 5) and log it."""
        job, worker, customer = thread.job, thread.worker, thread.customer
        price = f"Rs {thread.agreed_price:.0f}"
        expires = expiry_iso()
        worker_body = (f"Job {date_label(job['date'])} {job['start_time']}-{end_time_of(job)}, "
                       f"{job['area']}, {price}. Accept?")
        customer_body = f"Worker found: {worker['name']}, rated {worker.get('rating')}, {price}. Book?"
        self.db.insert_notification({"user_id": f"worker:{worker['id']}", "title": "New job offer",
                                     "body": worker_body, "deal_id": deal_id, "expires_at": expires})
        self.db.insert_notification({"user_id": f"customer:{customer['id']}", "title": "Worker found",
                                     "body": customer_body, "deal_id": deal_id, "expires_at": expires})
        for to, body in ((f"worker:{worker['id']}", worker_body), (f"customer:{customer['id']}", customer_body)):
            self.log(**{"from": "platform", "to": to, "type": "ask_human", "job_id": job["id"],
                        "hours": float(job["hours"]), "price": thread.agreed_price, "fair_min": thread.fair_min,
                        "deal_id": deal_id, "text": f"{body} (expires in {NOTIFICATION_MINUTES} min)"})

    def decide(self, initiator: str, worker_ctx: dict[str, Any] | None, customer: dict[str, Any] | None,
               job: dict[str, Any] | None) -> dict[str, Any]:
        """Initiating agent picks the best thread and a standby; create the deals."""
        viable = [t for t in self.threads if t.agreed_price is not None]
        summary: dict[str, Any] = {"threads": len(self.threads), "viable": len(viable)}
        if not viable:
            self.system("all", "No option reached a fair price; nothing to book.")
            return summary

        by_key = {(t.job_id if initiator == "worker" else t.worker_id): t for t in viable}
        if initiator == "worker":
            msg = worker_turn(worker_ctx, [], [t.worker_option() for t in viable], stage="decision", agent=self.agent)
            sender = f"worker:{worker_ctx['id']}"
        else:
            msg = customer_turn(customer, job, [], [t.customer_option() for t in viable], stage="decision", agent=self.agent)
            sender = f"customer:{customer['id']}"

        chosen = by_key.get(msg.get("job_id") or "")
        standby = by_key.get(msg.get("standby_job_id") or "")
        if chosen is None:
            chosen = max(viable, key=lambda t: t.agreed_price or 0)
        if standby is chosen:
            standby = None
        if standby is None:
            others = [t for t in viable if t is not chosen]
            standby = others[0] if others else None

        text = msg.get("text") or ""
        if msg.get("reasons"):
            text += " Reasons: " + "; ".join(msg["reasons"]) + "."
        self.log(**{"from": sender, "to": "platform", "type": "decision", "job_id": chosen.job_id,
                    "hours": float(chosen.job["hours"]), "price": chosen.agreed_price, "fair_min": chosen.fair_min,
                    "text": text})

        deal_id = self.create_deal(chosen, "pending")
        summary.update({"chosen_job": chosen.job_id, "chosen_worker": chosen.worker_id,
                        "price": chosen.agreed_price, "deal_id": deal_id})
        if standby is not None:
            standby_id = self.create_deal(standby, "standby")
            summary.update({"standby_job": standby.job_id, "standby_worker": standby.worker_id,
                            "standby_price": standby.agreed_price, "standby_deal_id": standby_id})
        self.notify(chosen, deal_id)
        return summary

    # --- the two flows ----------------------------------------------------------------

    def run_worker_mode(self, worker_id: str) -> dict[str, Any]:
        worker = self.db.get_worker(worker_id)
        if worker is None:
            raise ValueError(f"unknown worker {worker_id}")
        slots = worker.get("free_slots") or []
        slot = slots[0] if slots else None
        worker_ctx = self.worker_context(worker, slot)

        matches = match_jobs_for_worker(self.db, worker, slot)
        contacted: list[str] = []
        for m in matches:
            verdict = referee.screen_job(self.db, m["job"], self.run_id, use_llm=self.use_llm)
            if verdict["held"]:
                continue
            thread = self.make_thread(m["job"], m["customer"], worker, m["distance_km"], m["teaches_trade"])
            if thread is not None:
                self.threads.append(thread)
                contacted.append(f"{m['customer']['id']} ({m['job']['id']})")
        when = f"{slot['start']}-{slot['end']} {date_label(slot['date'])}" if slot else "his free time"
        self.system(f"worker:{worker_id}",
                    f"{worker['name']}'s agent is looking for work {when}. "
                    f"Contacted {len(contacted)} customer agents: {', '.join(contacted) or 'none'}.")

        self.negotiate("worker", {worker_id: worker_ctx})
        self.settle_open_threads()
        self.round = MAX_ROUNDS + 1
        return self.decide("worker", worker_ctx, None, None)

    def run_job_mode(self, job_id: str) -> dict[str, Any]:
        job = self.db.get_job(job_id)
        if job is None:
            raise ValueError(f"unknown job {job_id}")
        customer = self.db.get_customer(job["customer_id"])
        verdict = referee.screen_job(self.db, job, self.run_id, use_llm=self.use_llm)
        if verdict["held"]:
            return {"held": True, "reason": verdict["reason"]}

        matches = match_workers_for_job(self.db, job)
        worker_ctx_by_id: dict[str, dict[str, Any]] = {}
        contacted: list[str] = []
        for m in matches:
            w = m["worker"]
            thread = self.make_thread(job, customer, w, m["distance_km"], False)
            if thread is not None:
                self.threads.append(thread)
                slot = next((s for s in w.get("free_slots") or [] if s.get("date") == job["date"]), None)
                worker_ctx_by_id[w["id"]] = self.worker_context(w, slot)
                contacted.append(w["name"])
        self.system(f"customer:{customer['id']}",
                    f"{customer['name']}'s agent posted {job_id} ({job['description']}). "
                    f"Contacted {len(contacted)} worker agents: {', '.join(contacted) or 'none'}.")

        self.negotiate("customer", worker_ctx_by_id)
        self.settle_open_threads()
        self.round = MAX_ROUNDS + 1
        return self.decide("customer", None, customer, job)


    def execute(self, target_id: str) -> str:
        """Run the whole negotiation; mark the run done or failed. Never raises."""
        try:
            summary = self.run_worker_mode(target_id) if self.mode == "worker" else self.run_job_mode(target_id)
            self.db.finish_run(self.run_id, "done", summary)
        except Exception as exc:  # noqa: BLE001 - the demo must never crash
            log.error("run %s failed: %s\n%s", self.run_id, exc, traceback.format_exc())
            self.system("all", f"Run failed: {type(exc).__name__}: {exc}")
            self.db.finish_run(self.run_id, "failed", {"error": str(exc)})
        return self.run_id


def prepare_negotiation(
    mode: str,
    target_id: str,
    db: Database | None = None,
    agent: AgentFn = run_agent,
    use_llm: bool | None = None,
) -> Negotiation:
    """Create the run row now (so callers have a run_id) without negotiating yet."""
    return Negotiation(db or get_db(), mode, target_id, agent=agent, use_llm=use_llm)


def run_negotiation(
    mode: str,
    target_id: str,
    db: Database | None = None,
    agent: AgentFn = run_agent,
    use_llm: bool | None = None,
) -> str:
    """Run a full negotiation and return its run_id. Never raises.

    ``mode`` is ``"worker"`` (gap fill for a worker's free slot) or ``"job"``
    (a customer's job post). ``agent`` and ``use_llm`` are injectable so
    tests and offline demos never call the API.
    """
    return prepare_negotiation(mode, target_id, db, agent, use_llm).execute(target_id)


# --- cached runs (offline demo mode) ----------------------------------------------------

CACHE_DIR = Path(__file__).resolve().parents[1] / "demo" / "cached_runs"


def save_cached_run(db: Database, run_id: str, mode: str, path: Path | None = None) -> Path:
    """Save a finished run's messages, deals and notifications to demo/cached_runs/{mode}.json."""
    run = db.get_run(run_id) or {}
    deals = db.list_deals(run_id=run_id)
    deal_ids = {d["id"] for d in deals}
    payload = {
        "mode": mode, "run": run, "messages": db.get_log(run_id), "deals": deals,
        "notifications": [n for n in db.list_notifications() if n.get("deal_id") in deal_ids],
        "saved_at": now_iso(),
    }
    target = path or CACHE_DIR / f"{mode}.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")
    return target


def replay_cached_run(db: Database, mode: str, run_id: str, path: Path | None = None,
                      speed: float = 1.0, max_gap: float = 3.0) -> str:
    """Replay a cached run into agent_log under ``run_id`` with the original timing.

    Deals and notifications are recreated with fresh ids so the confirm flow
    works. Never calls Claude. Marks the run done (or failed if no cache).
    """
    source = path or CACHE_DIR / f"{mode}.json"
    if not source.exists():
        db.log_message({"run_id": run_id, "from": "platform", "to": "all", "type": "system",
                        "text": f"Offline demo: no cached run at {source.name}. Run once online to create it."})
        db.finish_run(run_id, "failed", {"error": f"no cached run for mode {mode}"})
        return run_id
    data = json.loads(source.read_text(encoding="utf-8"))
    deal_map: dict[str, str] = {}
    for d in data.get("deals", []):
        new = {k: v for k, v in d.items() if k not in ("id", "run_id", "created_at", "updated_at")}
        deal_map[d["id"]] = db.insert_deal({**new, "run_id": run_id})
    previous: datetime | None = None
    for m in data.get("messages", []):
        stamp = m.get("created_at")
        if previous is not None and stamp:
            try:
                gap = (datetime.fromisoformat(stamp) - previous).total_seconds()
                time.sleep(min(max(gap, 0) / speed, max_gap))
            except ValueError:
                pass
        if stamp:
            try:
                previous = datetime.fromisoformat(stamp)
            except ValueError:
                previous = None
        row = {k: v for k, v in m.items() if k not in ("id", "run_id", "created_at")}
        if row.get("deal_id"):
            row["deal_id"] = deal_map.get(row["deal_id"], row["deal_id"])
        db.log_message({**row, "run_id": run_id})
    for n in data.get("notifications", []):
        if n.get("status") != "unread":
            continue
        row = {k: v for k, v in n.items() if k not in ("id", "created_at", "expires_at", "status")}
        row["deal_id"] = deal_map.get(n.get("deal_id"), n.get("deal_id"))
        db.insert_notification({**row, "expires_at": expiry_iso()})
    summary = dict(data.get("run", {}).get("summary") or {})
    for key in ("deal_id", "standby_deal_id"):
        if summary.get(key) in deal_map:
            summary[key] = deal_map[summary[key]]
    summary["offline_replay"] = True
    db.finish_run(run_id, "done", summary)
    return run_id


# --- CLI ----------------------------------------------------------------------------

COLOURS = {"worker": "green", "customer": "cyan", "referee": "red", "platform": "magenta"}


def print_run(db: Database, run_id: str) -> None:
    """Print a run's conversation, deals and notifications in colour."""
    from rich.console import Console
    from rich.markup import escape
    from rich.table import Table

    console = Console(emoji=False)
    run = db.get_run(run_id) or {}
    console.rule(f"[bold]Run {run_id} ({run.get('mode')}) - {run.get('status')}")
    for m in db.get_log(run_id):
        who = m["from"].split(":")[0]
        colour = COLOURS.get(who, "white")
        price = f"Rs {m['price']:.0f}" if m.get("price") is not None else ""
        status = "[red]BLOCKED[/red] " if m.get("status") == "blocked" else ""
        console.print(f"[dim]r{m['round']}[/dim] [{colour}]{m['from']:>14}[/{colour}] -> "
                      f"[bold]{m['to']:<14}[/bold] [yellow]{m['type']:<12}[/yellow] {price:>7}  {status}{escape(m['text'])}")

    deals = db.list_deals(run_id=run_id)
    if deals:
        table = Table(title="Deals")
        for col in ("status", "job", "worker", "customer", "price", "fair_min", "time"):
            table.add_column(col)
        for d in deals:
            table.add_row(d["status"], d["job_id"], d["worker_id"], d["customer_id"],
                          f"Rs {d['price']:.0f}", f"Rs {d['fair_min']:.0f}", f"{d['start_time']}-{d['end_time']}")
        console.print(table)
    notes = [n for n in db.list_notifications() if any(d["id"] == n.get("deal_id") for d in deals)]
    for n in notes:
        console.print(f"[magenta]notify[/magenta] {escape(n['user_id'])}: {escape(n['title'])} - {escape(n['body'])}")
    console.print(f"[dim]summary: {run.get('summary')}[/dim]")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Run a Poori Dihari negotiation demo.")
    parser.add_argument("--demo", choices=["worker", "job"], required=True)
    parser.add_argument("--db", default=None, help="SQLite path (default: POORI_DB or poori_dihari.db)")
    parser.add_argument("--no-llm", action="store_true", help="Force rule-based agents")
    parser.add_argument("--no-cache", action="store_true", help="Do not save the run to demo/cached_runs")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.WARNING)

    db = reset(path=args.db)
    agent: AgentFn = (lambda *a, **k: None) if args.no_llm else run_agent
    use_llm = False if args.no_llm else None
    target = "aslam" if args.demo == "worker" else "job_D"
    run_id = run_negotiation(args.demo, target, db=db, agent=agent, use_llm=use_llm)
    print_run(db, run_id)
    if (db.get_run(run_id) or {}).get("status") == "done" and not args.no_cache:
        print(f"cached run saved to {save_cached_run(db, run_id, args.demo)}")


if __name__ == "__main__":
    main()
