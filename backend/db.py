"""SQLite storage for Poori Dihari.

One ``Database`` object wraps a connection to a SQLite file (or ``:memory:``
for tests). Tables follow the Inputs and Message format sections of
docs/rules.md. List-valued fields are stored as JSON text and decoded on read.

Usage::

    db = Database("poori_dihari.db")
    db.init_schema()
    db.insert_worker({...})
    worker = db.get_worker("aslam")
"""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any, Iterable

DEFAULT_DB_PATH = os.environ.get("POORI_DB", "poori_dihari.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS workers (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    phone           TEXT,
    gender          TEXT DEFAULT 'male',
    skill_level     TEXT NOT NULL,          -- unskilled | helper | skilled
    skills          TEXT NOT NULL DEFAULT '[]',   -- JSON list
    learning        TEXT,                   -- trade he is learning
    area            TEXT NOT NULL,
    lat             REAL,
    lon             REAL,
    radius_km       REAL NOT NULL DEFAULT 10,
    transport       TEXT,
    ask_per_hour    REAL NOT NULL,
    lowest_per_hour REAL NOT NULL,
    tools           TEXT NOT NULL DEFAULT '[]',   -- JSON list
    daily_target    REAL NOT NULL DEFAULT 0,
    wont_do         TEXT NOT NULL DEFAULT '[]',   -- JSON list of job types
    free_slots      TEXT NOT NULL DEFAULT '[]',   -- JSON list of {date,start,end}
    rating          REAL NOT NULL DEFAULT 0,
    jobs_done       INTEGER NOT NULL DEFAULT 0,
    verified        INTEGER NOT NULL DEFAULT 0,
    agent_contact_ok INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS customers (
    id                  TEXT PRIMARY KEY,
    name                TEXT NOT NULL,
    phone               TEXT,
    area                TEXT NOT NULL,
    lat                 REAL,
    lon                 REAL,
    address             TEXT,               -- shared only after both confirm
    rating              REAL NOT NULL DEFAULT 0,
    agent_contact_ok    INTEGER NOT NULL DEFAULT 1,
    saved_flexible_jobs TEXT NOT NULL DEFAULT '[]'  -- JSON list of job ids
);

CREATE TABLE IF NOT EXISTS jobs (
    id              TEXT PRIMARY KEY,
    customer_id     TEXT NOT NULL REFERENCES customers(id),
    description     TEXT NOT NULL,
    job_type        TEXT NOT NULL,          -- matched against worker skills / wont_do
    date            TEXT,                   -- YYYY-MM-DD, NULL when flexible
    start_time      TEXT,                   -- HH:MM
    end_time        TEXT,
    flexible        INTEGER NOT NULL DEFAULT 0,
    flexible_window TEXT,                   -- JSON {date_from,date_to,start,end}
    offer           REAL NOT NULL,
    max_fee         REAL NOT NULL,
    skill_level     TEXT NOT NULL,
    hours           REAL NOT NULL,
    num_workers     INTEGER NOT NULL DEFAULT 1,
    hardship        TEXT NOT NULL DEFAULT '[]',   -- JSON list
    tools_provided  INTEGER NOT NULL DEFAULT 1,
    urgency         TEXT NOT NULL DEFAULT 'normal',
    min_rating      REAL NOT NULL DEFAULT 0,
    female_worker   INTEGER NOT NULL DEFAULT 0,
    area            TEXT NOT NULL,
    lat             REAL,
    lon             REAL,
    status          TEXT NOT NULL DEFAULT 'open',  -- open | booked | cancelled
    created_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schedule (
    id          TEXT PRIMARY KEY,
    worker_id   TEXT NOT NULL REFERENCES workers(id),
    date        TEXT NOT NULL,
    start_time  TEXT NOT NULL,
    end_time    TEXT NOT NULL,
    title       TEXT NOT NULL,
    area        TEXT,
    price       REAL NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'confirmed',  -- confirmed | locked
    job_id      TEXT,
    deal_id     TEXT
);

CREATE TABLE IF NOT EXISTS deals (
    id              TEXT PRIMARY KEY,
    run_id          TEXT,
    job_id          TEXT NOT NULL REFERENCES jobs(id),
    worker_id       TEXT NOT NULL REFERENCES workers(id),
    customer_id     TEXT NOT NULL REFERENCES customers(id),
    price           REAL NOT NULL,
    hours           REAL NOT NULL,
    fair_min        REAL,
    date            TEXT,
    start_time      TEXT,
    end_time        TEXT,
    status          TEXT NOT NULL DEFAULT 'pending',
                    -- pending | booked | standby | cancelled | expired
    worker_answer   TEXT,                   -- NULL | yes | no
    customer_answer TEXT,
    reason          TEXT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_log (
    id          TEXT PRIMARY KEY,
    run_id      TEXT NOT NULL,
    round       INTEGER NOT NULL DEFAULT 0,
    "from"      TEXT NOT NULL,              -- worker:aslam | customer:B | referee | platform
    "to"        TEXT NOT NULL,
    type        TEXT NOT NULL,
    job_id      TEXT,
    hours       REAL,
    price       REAL,
    fair_min    REAL,
    status      TEXT NOT NULL DEFAULT 'passed',   -- passed | blocked
    text        TEXT NOT NULL DEFAULT '',
    deal_id     TEXT,
    created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_log_run ON agent_log(run_id);

CREATE TABLE IF NOT EXISTS notifications (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL,              -- worker:aslam | customer:B
    title       TEXT NOT NULL,
    body        TEXT NOT NULL,
    deal_id     TEXT,
    status      TEXT NOT NULL DEFAULT 'unread',  -- unread | answered | expired
    created_at  TEXT NOT NULL,
    expires_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
    run_id      TEXT PRIMARY KEY,
    mode        TEXT NOT NULL,              -- worker_initiated | customer_initiated
    initiator   TEXT,                       -- worker id or job id
    status      TEXT NOT NULL DEFAULT 'running',  -- running | done | failed
    summary     TEXT NOT NULL DEFAULT '{}', -- JSON
    started_at  TEXT NOT NULL,
    finished_at TEXT
);
"""

TABLES: tuple[str, ...] = (
    "workers", "customers", "jobs", "schedule", "deals",
    "agent_log", "notifications", "runs",
)

JSON_COLUMNS: dict[str, set[str]] = {
    "workers": {"skills", "tools", "wont_do", "free_slots"},
    "customers": {"saved_flexible_jobs"},
    "jobs": {"hardship", "flexible_window"},
    "schedule": set(),
    "deals": set(),
    "agent_log": set(),
    "notifications": set(),
    "runs": {"summary"},
}

MESSAGE_TYPES: frozenset[str] = frozenset({
    "work_request", "job_request", "offer", "counter", "accept",
    "decline", "blocked", "decision", "ask_human", "system",
})


def now_iso() -> str:
    """Current UTC time as an ISO-8601 string."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str = "") -> str:
    """Short random id, optionally prefixed (e.g. ``deal_3f2a…``)."""
    token = uuid.uuid4().hex[:12]
    return f"{prefix}_{token}" if prefix else token


def _q(name: str) -> str:
    """Quote a column name so reserved words like ``from`` work."""
    return f'"{name}"'


class Database:
    """Thin wrapper around a sqlite3 connection with per-table helpers."""

    def __init__(self, path: str | None = None) -> None:
        self.path = path or DEFAULT_DB_PATH
        self.conn = sqlite3.connect(self.path, check_same_thread=False, timeout=30)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")
        if self.path != ":memory:":
            self.conn.execute("PRAGMA journal_mode = WAL")

    # ----- lifecycle -------------------------------------------------------

    def init_schema(self) -> None:
        """Create all tables if they do not exist."""
        self.conn.executescript(SCHEMA)
        self.conn.commit()

    def clear(self) -> None:
        """Delete every row from every table (schema stays)."""
        for table in reversed(TABLES):
            self.conn.execute(f"DELETE FROM {table}")
        self.conn.commit()

    def close(self) -> None:
        """Close the connection."""
        self.conn.close()

    # ----- generic helpers -------------------------------------------------

    def _encode(self, table: str, row: dict[str, Any]) -> dict[str, Any]:
        out = dict(row)
        for col in JSON_COLUMNS[table]:
            if col in out and not isinstance(out[col], str):
                out[col] = json.dumps(out[col])
        return out

    def _decode(self, table: str, row: sqlite3.Row | None) -> dict[str, Any] | None:
        if row is None:
            return None
        out = dict(row)
        for col in JSON_COLUMNS[table]:
            if out.get(col) is not None and isinstance(out[col], str):
                try:
                    out[col] = json.loads(out[col])
                except json.JSONDecodeError:
                    pass
        return out

    def _insert(self, table: str, row: dict[str, Any]) -> None:
        data = self._encode(table, row)
        cols = ", ".join(_q(c) for c in data)
        marks = ", ".join("?" for _ in data)
        self.conn.execute(
            f"INSERT INTO {table} ({cols}) VALUES ({marks})", tuple(data.values())
        )
        self.conn.commit()

    def _update(self, table: str, key_col: str, key: str, fields: dict[str, Any]) -> None:
        if not fields:
            return
        data = self._encode(table, fields)
        sets = ", ".join(f"{_q(c)} = ?" for c in data)
        self.conn.execute(
            f"UPDATE {table} SET {sets} WHERE {_q(key_col)} = ?",
            (*data.values(), key),
        )
        self.conn.commit()

    def _get(self, table: str, key_col: str, key: str) -> dict[str, Any] | None:
        row = self.conn.execute(
            f"SELECT * FROM {table} WHERE {_q(key_col)} = ?", (key,)
        ).fetchone()
        return self._decode(table, row)

    def _select(
        self,
        table: str,
        where: dict[str, Any] | None = None,
        order_by: str | None = None,
    ) -> list[dict[str, Any]]:
        where = {k: v for k, v in (where or {}).items() if v is not None}
        sql = f"SELECT * FROM {table}"
        params: tuple[Any, ...] = ()
        if where:
            sql += " WHERE " + " AND ".join(f"{_q(k)} = ?" for k in where)
            params = tuple(where.values())
        if order_by:
            sql += f" ORDER BY {order_by}"
        rows = self.conn.execute(sql, params).fetchall()
        return [self._decode(table, r) for r in rows]  # type: ignore[misc]

    def count(self, table: str) -> int:
        """Number of rows in ``table``."""
        return self.conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]

    # ----- workers ---------------------------------------------------------

    def insert_worker(self, worker: dict[str, Any]) -> str:
        """Insert a worker; returns its id."""
        self._insert("workers", worker)
        return worker["id"]

    def get_worker(self, worker_id: str) -> dict[str, Any] | None:
        return self._get("workers", "id", worker_id)

    def list_workers(self, skill_level: str | None = None) -> list[dict[str, Any]]:
        return self._select("workers", {"skill_level": skill_level}, order_by="name")

    def update_worker(self, worker_id: str, **fields: Any) -> None:
        self._update("workers", "id", worker_id, fields)

    # ----- customers -------------------------------------------------------

    def insert_customer(self, customer: dict[str, Any]) -> str:
        self._insert("customers", customer)
        return customer["id"]

    def get_customer(self, customer_id: str) -> dict[str, Any] | None:
        return self._get("customers", "id", customer_id)

    def list_customers(self, agent_contact_ok: bool | None = None) -> list[dict[str, Any]]:
        where = {"agent_contact_ok": None if agent_contact_ok is None else int(agent_contact_ok)}
        return self._select("customers", where, order_by="id")

    # ----- jobs ------------------------------------------------------------

    def insert_job(self, job: dict[str, Any]) -> str:
        job = {"created_at": now_iso(), **job}
        self._insert("jobs", job)
        return job["id"]

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        return self._get("jobs", "id", job_id)

    def list_jobs(
        self,
        status: str | None = None,
        customer_id: str | None = None,
        date: str | None = None,
    ) -> list[dict[str, Any]]:
        return self._select(
            "jobs", {"status": status, "customer_id": customer_id, "date": date},
            order_by="date, start_time",
        )

    def update_job(self, job_id: str, **fields: Any) -> None:
        self._update("jobs", "id", job_id, fields)

    # ----- schedule --------------------------------------------------------

    def insert_schedule(self, slot: dict[str, Any]) -> str:
        slot = {"id": new_id("slot"), **slot}
        self._insert("schedule", slot)
        return slot["id"]

    def worker_schedule(self, worker_id: str, date: str | None = None) -> list[dict[str, Any]]:
        """Confirmed and locked slots for a worker, ordered by start time."""
        return self._select(
            "schedule", {"worker_id": worker_id, "date": date}, order_by="date, start_time"
        )

    def worker_confirmed_total(self, worker_id: str, date: str | None = None) -> float:
        """Sum of prices for a worker's confirmed slots on ``date`` (or all)."""
        return sum(s["price"] for s in self.worker_schedule(worker_id, date)
                   if s["status"] == "confirmed")

    def delete_schedule(self, slot_id: str) -> None:
        self.conn.execute("DELETE FROM schedule WHERE id = ?", (slot_id,))
        self.conn.commit()

    # ----- deals -----------------------------------------------------------

    def insert_deal(self, deal: dict[str, Any]) -> str:
        ts = now_iso()
        deal = {"id": new_id("deal"), "status": "pending", "created_at": ts, "updated_at": ts, **deal}
        self._insert("deals", deal)
        return deal["id"]

    def get_deal(self, deal_id: str) -> dict[str, Any] | None:
        return self._get("deals", "id", deal_id)

    def list_deals(
        self,
        run_id: str | None = None,
        job_id: str | None = None,
        worker_id: str | None = None,
        customer_id: str | None = None,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        return self._select(
            "deals",
            {"run_id": run_id, "job_id": job_id, "worker_id": worker_id,
             "customer_id": customer_id, "status": status},
            order_by="created_at",
        )

    def update_deal(self, deal_id: str, **fields: Any) -> None:
        self._update("deals", "id", deal_id, {**fields, "updated_at": now_iso()})

    # ----- agent_log -------------------------------------------------------

    def log_message(self, msg: dict[str, Any]) -> str:
        """Save one agent message (format in docs/rules.md); returns its id."""
        if msg.get("type") not in MESSAGE_TYPES:
            raise ValueError(f"unknown message type {msg.get('type')!r}")
        row = {
            "id": new_id("msg"),
            "round": 0,
            "status": "passed",
            "text": "",
            "created_at": now_iso(),
            **msg,
        }
        self._insert("agent_log", row)
        return row["id"]

    def get_log(self, run_id: str, viewer: str | None = None) -> list[dict[str, Any]]:
        """Messages for a run, oldest first.

        With ``viewer`` (e.g. ``"customer:B"``) only messages sent by or to
        that party are returned (rule 7). Worker viewers also see referee and
        platform messages addressed to them, which the same filter covers.
        """
        if viewer is None:
            rows = self.conn.execute(
                "SELECT * FROM agent_log WHERE run_id = ? ORDER BY created_at, rowid",
                (run_id,),
            ).fetchall()
        elif viewer.startswith("worker:"):
            rows = self.conn.execute(
                'SELECT * FROM agent_log WHERE run_id = ? AND ("from" = ? OR "to" = ? OR '
                '("from" = \'referee\' AND job_id IS NOT NULL AND job_id IN ('
                '  SELECT DISTINCT job_id FROM agent_log WHERE run_id = ? AND ("from" = ? OR "to" = ?)))) '
                "ORDER BY created_at, rowid",
                (run_id, viewer, viewer, run_id, viewer, viewer),
            ).fetchall()
        else:
            rows = self.conn.execute(
                'SELECT * FROM agent_log WHERE run_id = ? AND ("from" = ? OR "to" = ?) '
                "ORDER BY created_at, rowid",
                (run_id, viewer, viewer),
            ).fetchall()
        return [dict(r) for r in rows]

    # ----- notifications ---------------------------------------------------

    def insert_notification(self, note: dict[str, Any]) -> str:
        note = {"id": new_id("ntf"), "status": "unread", "created_at": now_iso(), **note}
        self._insert("notifications", note)
        return note["id"]

    def get_notification(self, note_id: str) -> dict[str, Any] | None:
        return self._get("notifications", "id", note_id)

    def list_notifications(
        self, user_id: str | None = None, status: str | None = None
    ) -> list[dict[str, Any]]:
        return self._select(
            "notifications", {"user_id": user_id, "status": status}, order_by="created_at"
        )

    def update_notification(self, note_id: str, **fields: Any) -> None:
        self._update("notifications", "id", note_id, fields)

    def expire_notifications(self, now: str | None = None) -> int:
        """Mark unread notifications past ``expires_at`` as expired; returns count."""
        cur = self.conn.execute(
            "UPDATE notifications SET status = 'expired' "
            "WHERE status = 'unread' AND expires_at <= ?",
            (now or now_iso(),),
        )
        self.conn.commit()
        return cur.rowcount

    # ----- runs ------------------------------------------------------------

    def insert_run(self, mode: str, initiator: str | None = None, run_id: str | None = None) -> str:
        run = {
            "run_id": run_id or new_id("run"),
            "mode": mode,
            "initiator": initiator,
            "status": "running",
            "summary": {},
            "started_at": now_iso(),
        }
        self._insert("runs", run)
        return run["run_id"]

    def get_run(self, run_id: str) -> dict[str, Any] | None:
        return self._get("runs", "run_id", run_id)

    def list_runs(self, status: str | None = None) -> list[dict[str, Any]]:
        return self._select("runs", {"status": status}, order_by="started_at DESC")

    def finish_run(self, run_id: str, status: str = "done", summary: dict[str, Any] | None = None) -> None:
        fields: dict[str, Any] = {"status": status, "finished_at": now_iso()}
        if summary is not None:
            fields["summary"] = summary
        self._update("runs", "run_id", run_id, fields)


def get_db(path: str | None = None) -> Database:
    """Open (and initialise) a database; convenience for scripts and the API."""
    db = Database(path)
    db.init_schema()
    return db
