"""Booking and cancelling deals.

``confirm`` records a human's yes or no. When both say yes the deal is
booked: the slot is confirmed in the worker's schedule (rule 6), competing
deals for that slot are cancelled, the address is shared (rule 8) and the
worker's plan grows. A no cancels the deal and offers the standby.

``cancel`` frees a booked or pending deal's slot and, if the worker is now
short of his daily target, starts a fresh worker-initiated negotiation for
that slot (auto replan).
"""

from __future__ import annotations

from typing import Any, Callable

from agents import referee
from backend.db import Database
from backend.notifications import notify_users, offer_standby


class DealError(ValueError):
    """Raised for a bad confirm/cancel request (wrong user, wrong state)."""


def _side(deal: dict[str, Any], user: str) -> str:
    if user == f"worker:{deal['worker_id']}":
        return "worker"
    if user == f"customer:{deal['customer_id']}":
        return "customer"
    raise DealError(f"{user} is not a party to deal {deal['id']}")


def _answer_notifications(db: Database, deal_id: str, user: str) -> None:
    for n in db.list_notifications(user_id=user, status="unread"):
        if n.get("deal_id") == deal_id:
            db.update_notification(n["id"], status="answered")


def _overlaps(a_start: str, a_end: str, b_start: str, b_end: str) -> bool:
    return a_start < b_end and a_end > b_start


def _cancel_competitors(db: Database, deal: dict[str, Any]) -> list[str]:
    """Cancel other live deals for the same worker and time, or the same job."""
    cancelled: list[str] = []
    for other in db.list_deals(worker_id=deal["worker_id"]) + db.list_deals(job_id=deal["job_id"]):
        if other["id"] == deal["id"] or other["status"] not in ("pending", "standby"):
            continue
        same_slot = other.get("date") == deal.get("date") and _overlaps(
            other.get("start_time") or "00:00", other.get("end_time") or "23:59",
            deal.get("start_time") or "00:00", deal.get("end_time") or "23:59")
        if same_slot or other["job_id"] == deal["job_id"]:
            db.update_deal(other["id"], status="cancelled", reason=f"slot taken by booked deal {deal['id']}")
            for n in db.list_notifications(status="unread"):
                if n.get("deal_id") == other["id"]:
                    db.update_notification(n["id"], status="expired")
            db.log_message({"run_id": other.get("run_id") or "manual", "from": "platform", "to": "all",
                            "type": "system", "job_id": other["job_id"], "deal_id": other["id"],
                            "text": f"Deal {other['id']} cancelled: {deal['worker_id']}'s slot "
                                    f"{deal['start_time']}-{deal['end_time']} is booked by {deal['id']}."})
            cancelled.append(other["id"])
    return cancelled


def book(db: Database, deal: dict[str, Any]) -> dict[str, Any]:
    """Both sides said yes: lock and confirm the slot, cancel competitors, share the address."""
    job = db.get_job(deal["job_id"]) or {}
    customer = db.get_customer(deal["customer_id"]) or {}
    worker = db.get_worker(deal["worker_id"]) or {}
    slot_id = referee.lock_slot(db, deal["worker_id"], deal["date"], deal["start_time"], deal["end_time"],
                                deal_id=deal["id"], title=job.get("description", "Booked job"),
                                job_id=deal["job_id"], area=job.get("area"), price=deal["price"])
    referee.confirm_slot(db, deal["id"])
    db.update_deal(deal["id"], status="booked")
    db.update_job(deal["job_id"], status="booked")
    cancelled = _cancel_competitors(db, deal)
    address = customer.get("address") or customer.get("area") or ""
    run_id = deal.get("run_id") or "manual"
    db.log_message({"run_id": run_id, "from": "platform", "to": f"worker:{deal['worker_id']}", "type": "system",
                    "job_id": deal["job_id"], "deal_id": deal["id"], "price": deal["price"],
                    "text": f"Booked: {job.get('description')} on {deal['date']} {deal['start_time']}-{deal['end_time']} "
                            f"for Rs {deal['price']:.0f}. Address: {address}."})
    db.log_message({"run_id": run_id, "from": "platform", "to": f"customer:{deal['customer_id']}", "type": "system",
                    "job_id": deal["job_id"], "deal_id": deal["id"], "price": deal["price"],
                    "text": f"Booked: {worker.get('name')} will come on {deal['date']} at {deal['start_time']} "
                            f"for Rs {deal['price']:.0f}. Your address has been shared with him."})
    notify_users(db, deal, "Booked", {
        f"worker:{deal['worker_id']}": f"Confirmed: {job.get('description')} {deal['start_time']}-{deal['end_time']}, "
                                       f"Rs {deal['price']:.0f}. Address: {address}",
        f"customer:{deal['customer_id']}": f"Confirmed: {worker.get('name')} at {deal['start_time']}, "
                                           f"Rs {deal['price']:.0f}. Address shared.",
    })
    return {"deal": db.get_deal(deal["id"]), "address": address, "slot_id": slot_id, "cancelled": cancelled}


def confirm(db: Database, deal_id: str, user: str, answer: str) -> dict[str, Any]:
    """Record one side's yes/no on a pending deal.

    Returns ``{"deal", "booked", "address", "standby_offered", "waiting_for", "cancelled"}``.
    """
    deal = db.get_deal(deal_id)
    if deal is None:
        raise DealError(f"unknown deal {deal_id}")
    if deal["status"] != "pending":
        raise DealError(f"deal {deal_id} is {deal['status']}, not pending")
    answer = answer.strip().lower()
    if answer not in ("yes", "no"):
        raise DealError("answer must be 'yes' or 'no'")
    side = _side(deal, user)
    db.update_deal(deal_id, **{f"{side}_answer": answer})
    _answer_notifications(db, deal_id, user)
    deal = db.get_deal(deal_id)
    run_id = deal.get("run_id") or "manual"
    db.log_message({"run_id": run_id, "from": user, "to": "platform", "type": "system", "job_id": deal["job_id"],
                    "deal_id": deal_id, "price": deal["price"], "text": f"{user} answered {answer} to deal {deal_id}."})

    result: dict[str, Any] = {"deal": deal, "booked": False, "address": None, "standby_offered": None,
                              "waiting_for": None, "cancelled": []}
    if answer == "no":
        db.update_deal(deal_id, status="cancelled", reason=f"{user} declined")
        other = "customer" if side == "worker" else "worker"
        for n in db.list_notifications(status="unread"):
            if n.get("deal_id") == deal_id:
                db.update_notification(n["id"], status="expired")
        db.log_message({"run_id": run_id, "from": "platform", "to": f"{other}:{deal[other + '_id']}",
                        "type": "system", "job_id": deal["job_id"], "deal_id": deal_id,
                        "text": f"Deal {deal_id} was declined by the {side}."})
        result["deal"] = db.get_deal(deal_id)
        result["standby_offered"] = offer_standby(db, deal, "declined")
        return result

    if deal["worker_answer"] == "yes" and deal["customer_answer"] == "yes":
        booked = book(db, deal)
        result.update({"deal": booked["deal"], "booked": True, "address": booked["address"],
                       "cancelled": booked["cancelled"]})
        return result

    result["waiting_for"] = "customer" if side == "worker" else "worker"
    return result


def cancel(
    db: Database,
    deal_id: str,
    user: str,
    reason: str,
    replan: Callable[[str], str] | None = None,
) -> dict[str, Any]:
    """Cancel a booked or pending deal, free the slot, and auto-replan if needed.

    ``replan(worker_id)`` starts a worker-initiated negotiation and returns
    its run_id; it is called only when the worker is now short of target.
    """
    deal = db.get_deal(deal_id)
    if deal is None:
        raise DealError(f"unknown deal {deal_id}")
    if deal["status"] not in ("booked", "pending", "standby"):
        raise DealError(f"deal {deal_id} is {deal['status']} and cannot be cancelled")
    side = _side(deal, user)
    was_booked = deal["status"] == "booked"
    db.update_deal(deal_id, status="cancelled", reason=f"{user}: {reason}")
    db.conn.execute("DELETE FROM schedule WHERE deal_id = ?", (deal_id,))
    db.conn.commit()
    if was_booked:
        db.update_job(deal["job_id"], status="open" if side == "worker" else "cancelled")
    for n in db.list_notifications(status="unread"):
        if n.get("deal_id") == deal_id:
            db.update_notification(n["id"], status="expired")
    run_id = deal.get("run_id") or "manual"
    other = "customer" if side == "worker" else "worker"
    text = f"Deal {deal_id} cancelled by the {side}: {reason}. Slot {deal['date']} {deal['start_time']}-{deal['end_time']} is free again."
    db.log_message({"run_id": run_id, "from": user, "to": "platform", "type": "system",
                    "job_id": deal["job_id"], "deal_id": deal_id, "text": text})
    db.log_message({"run_id": run_id, "from": "platform", "to": f"{other}:{deal[other + '_id']}",
                    "type": "system", "job_id": deal["job_id"], "deal_id": deal_id, "text": text})

    result: dict[str, Any] = {"deal": db.get_deal(deal_id), "replan_run_id": None, "short_by": 0}
    worker = db.get_worker(deal["worker_id"])
    if worker and deal.get("date"):
        earned = db.worker_confirmed_total(worker["id"], deal["date"])
        short_by = max(float(worker.get("daily_target") or 0) - earned, 0)
        result["short_by"] = short_by
        if short_by > 0:
            slot = {"date": deal["date"], "start": deal["start_time"], "end": deal["end_time"]}
            slots = [s for s in worker.get("free_slots") or [] if s.get("date") == deal["date"]]
            if not any(s.get("start") <= slot["start"] and s.get("end") >= slot["end"] for s in slots):
                db.update_worker(worker["id"], free_slots=(worker.get("free_slots") or []) + [slot])
            if replan is not None:
                result["replan_run_id"] = replan(worker["id"])
    return result
