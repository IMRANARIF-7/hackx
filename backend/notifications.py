"""Notifications and the standby fallback.

Humans get a notification for every pending deal (rule 5). Notifications
expire after 30 minutes; when one expires, or someone says no, the standby
deal from the same run is offered instead.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from backend.db import Database, now_iso

NOTIFICATION_MINUTES = 30


def expiry_iso(minutes: int = NOTIFICATION_MINUTES) -> str:
    """ISO timestamp ``minutes`` from now (UTC)."""
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat(timespec="seconds")


def date_label(date: str | None) -> str:
    """'today', 'tomorrow' or the ISO date."""
    from backend.seed import demo_dates

    today, tomorrow = demo_dates()
    return {today: "today", tomorrow: "tomorrow"}.get(date or "", date or "")


def deal_bodies(db: Database, deal: dict[str, Any]) -> tuple[str, str]:
    """(worker body, customer body) for a deal's notifications."""
    job = db.get_job(deal["job_id"]) or {}
    worker = db.get_worker(deal["worker_id"]) or {}
    price = f"Rs {deal['price']:.0f}"
    worker_body = (f"Job {date_label(deal.get('date'))} {deal.get('start_time')}-{deal.get('end_time')}, "
                   f"{job.get('area', '')}, {price}. Accept?")
    customer_body = f"Worker found: {worker.get('name', deal['worker_id'])}, rated {worker.get('rating')}, {price}. Book?"
    return worker_body, customer_body


def notify_deal(db: Database, deal: dict[str, Any], title_prefix: str = "") -> list[str]:
    """Create the two notifications and ask_human log rows for a deal."""
    worker_body, customer_body = deal_bodies(db, deal)
    expires = expiry_iso()
    ids = []
    for user, title, body in (
        (f"worker:{deal['worker_id']}", f"{title_prefix}New job offer", worker_body),
        (f"customer:{deal['customer_id']}", f"{title_prefix}Worker found", customer_body),
    ):
        ids.append(db.insert_notification({"user_id": user, "title": title, "body": body,
                                           "deal_id": deal["id"], "expires_at": expires}))
        db.log_message({"run_id": deal.get("run_id") or "manual", "from": "platform", "to": user,
                        "type": "ask_human", "job_id": deal["job_id"], "hours": deal.get("hours"),
                        "price": deal.get("price"), "fair_min": deal.get("fair_min"), "deal_id": deal["id"],
                        "text": f"{body} (expires in {NOTIFICATION_MINUTES} min)"})
    return ids


def notify_users(db: Database, deal: dict[str, Any], title: str, bodies: dict[str, str], expires_minutes: int = 24 * 60) -> None:
    """Informational notifications (no answer needed) for the people on a deal."""
    for user, body in bodies.items():
        db.insert_notification({"user_id": user, "title": title, "body": body, "deal_id": deal["id"],
                                "status": "answered", "expires_at": expiry_iso(expires_minutes)})


def standby_for(db: Database, deal: dict[str, Any]) -> dict[str, Any] | None:
    """The standby deal from the same run, if any."""
    if not deal.get("run_id"):
        return None
    standbys = db.list_deals(run_id=deal["run_id"], status="standby")
    return standbys[0] if standbys else None


def offer_standby(db: Database, deal: dict[str, Any], why: str) -> dict[str, Any] | None:
    """Promote the run's standby deal to pending and notify both sides."""
    standby = standby_for(db, deal)
    run_id = deal.get("run_id") or "manual"
    if standby is None:
        db.log_message({"run_id": run_id, "from": "platform", "to": "all", "type": "system",
                        "job_id": deal["job_id"], "deal_id": deal["id"],
                        "text": f"Deal {deal['id']} {why}; no standby deal is available."})
        return None
    db.update_deal(standby["id"], status="pending", reason=f"offered after {deal['id']} {why}")
    standby = db.get_deal(standby["id"])
    db.log_message({"run_id": run_id, "from": "platform", "to": "all", "type": "system",
                    "job_id": standby["job_id"], "deal_id": standby["id"],
                    "text": f"Deal {deal['id']} {why}; offering the standby deal {standby['id']} "
                            f"({standby['worker_id']} / {standby['job_id']}, Rs {standby['price']:.0f})."})
    notify_deal(db, standby, title_prefix="Standby: ")
    return standby


def expire_and_offer_standby(db: Database, now: str | None = None) -> list[dict[str, Any]]:
    """Expire overdue notifications; expire their pending deals and offer standbys.

    Returns the standby deals that were offered.
    """
    now = now or now_iso()
    overdue = [n for n in db.list_notifications(status="unread") if n["expires_at"] <= now]
    db.expire_notifications(now)
    offered: list[dict[str, Any]] = []
    for deal_id in dict.fromkeys(n["deal_id"] for n in overdue if n.get("deal_id")):
        deal = db.get_deal(deal_id)
        if deal is None or deal["status"] != "pending":
            continue
        db.update_deal(deal_id, status="expired", reason="no answer within 30 minutes")
        db.log_message({"run_id": deal.get("run_id") or "manual", "from": "platform", "to": "all",
                        "type": "system", "job_id": deal["job_id"], "deal_id": deal_id,
                        "text": f"Deal {deal_id} expired: no answer within {NOTIFICATION_MINUTES} minutes."})
        standby = offer_standby(db, deal, "expired")
        if standby:
            offered.append(standby)
    return offered
