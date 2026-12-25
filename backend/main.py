"""Poori Dihari API (FastAPI).

Start with::

    uvicorn backend.main:app --reload

Docs at http://127.0.0.1:8000/docs. The mobile app only talks to this API.
Negotiations run in background threads; poll ``/agents/status`` and
``/agents/log``. Every log read needs a ``viewer`` (rule 7).
"""

from __future__ import annotations

import logging
import os
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Callable, Iterator, Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from agents import referee
from agents.engine import prepare_negotiation, replay_cached_run, save_cached_run
from agents.llm import llm_available, run_agent
from backend import deals as deals_mod
from backend.db import DEFAULT_DB_PATH, Database, new_id
from backend.fair_pay import fair_min
from backend.matching import end_time_of
from backend.notifications import expire_and_offer_standby
from backend.seed import demo_dates, reset
from vision.scope import scope_job

load_dotenv()
log = logging.getLogger(__name__)

AgentFn = Callable[..., dict[str, Any] | None]
ROOT = Path(__file__).resolve().parents[1]
FRONTEND_FILE = ROOT / "frontend" / "index.html"
WEB_DIR = ROOT / "web"


# --- Pydantic models --------------------------------------------------------------


class Loose(BaseModel):
    """Base for rows coming from SQLite: unknown columns are kept."""

    model_config = ConfigDict(extra="allow")


class HealthOut(BaseModel):
    status: str
    llm: bool
    offline_demo: bool
    db: str


class ResetOut(BaseModel):
    workers: int
    customers: int
    jobs: int
    schedule: int


class FreeSlot(BaseModel):
    date: str
    start: str
    end: str


class AvailabilityIn(BaseModel):
    free_slots: list[FreeSlot] | None = None
    ask_per_hour: float | None = Field(None, gt=0)
    lowest_per_hour: float | None = Field(None, gt=0)
    radius_km: float | None = Field(None, gt=0)


class WorkerOut(Loose):
    id: str
    name: str
    skill_level: str
    area: str
    rating: float
    ask_per_hour: float
    lowest_per_hour: float
    radius_km: float
    free_slots: list[dict[str, Any]]


class JobIn(BaseModel):
    customer_id: str
    description: str = Field(min_length=3)
    job_type: str
    date: str | None = None
    start_time: str | None = None
    flexible: bool = False
    flexible_window: dict[str, Any] | None = None
    offer: float = Field(gt=0)
    max_fee: float = Field(gt=0)
    skill_level: Literal["unskilled", "helper", "skilled"]
    hours: float = Field(gt=0, le=12)
    num_workers: int = Field(1, ge=1)
    hardship: list[Literal["heavy", "dirty", "height", "weather", "odd_hours", "urgent"]] = []
    tools_provided: bool = True
    urgency: str = "normal"
    min_rating: float = Field(0, ge=0, le=5)
    female_worker: bool = False
    area: str | None = None
    lat: float | None = None
    lon: float | None = None


class SafetyOut(BaseModel):
    flag: bool
    reason: str
    source: str


class JobOut(Loose):
    id: str
    customer_id: str
    description: str
    status: str
    fair_min: int | None = None
    safety: SafetyOut | None = None


class DraftOut(Loose):
    category: str
    title: str
    skill: str
    hours: float
    hardship: list[str]
    tools: list[str]
    safety_flags: list[str]
    summary: str
    needs_review: bool
    fair_min: int
    explain: dict[str, Any]
    source: str


class RunStarted(BaseModel):
    run_id: str
    mode: str
    status: str
    offline_replay: bool = False


class DealOut(Loose):
    id: str
    job_id: str
    worker_id: str
    customer_id: str
    price: float
    status: str
    worker_answer: str | None = None
    customer_answer: str | None = None


class RunStatus(Loose):
    run_id: str
    mode: str
    status: str
    summary: dict[str, Any]
    started_at: str
    finished_at: str | None = None
    deals: list[DealOut] = []


class MessageOut(Loose):
    id: str
    run_id: str
    round: int
    type: str
    status: str
    text: str
    created_at: str
    from_: str = Field(alias="from")
    to: str
    price: float | None = None
    job_id: str | None = None
    deal_id: str | None = None

    model_config = ConfigDict(extra="allow", populate_by_name=True)


class LogOut(BaseModel):
    run_id: str
    viewer: str
    run_status: str | None
    messages: list[MessageOut]
    last_id: str | None


class NotificationOut(Loose):
    id: str
    user_id: str
    title: str
    body: str
    status: str
    deal_id: str | None = None
    created_at: str
    expires_at: str


class ConfirmIn(BaseModel):
    user: str = Field(pattern=r"^(worker|customer):.+")
    answer: Literal["yes", "no"]


class ConfirmOut(BaseModel):
    deal: DealOut
    booked: bool
    address: str | None
    waiting_for: str | None
    standby_offered: DealOut | None
    cancelled: list[str]


class CancelIn(BaseModel):
    user: str = Field(pattern=r"^(worker|customer):.+")
    reason: str = "no reason given"


class CancelOut(BaseModel):
    deal: DealOut
    replan_run_id: str | None
    short_by: float


class PlanOut(BaseModel):
    worker_id: str
    date: str
    daily_target: float
    confirmed_total: float
    gap: float
    jobs: list[dict[str, Any]]
    pending_deals: list[DealOut]


class HunarOut(BaseModel):
    worker_id: str
    name: str
    level: str
    skills: list[str]
    learning: str | None
    jobs_done: int
    rating: float
    verified: bool
    tools: list[str]


Hardship = Literal["heavy", "dirty", "height", "weather", "odd_hours", "urgent"]


class Person(BaseModel):
    id: str
    name: str
    area: str


class PeopleOut(BaseModel):
    workers: list[Person]
    customers: list[Person]


class FairPriceOut(BaseModel):
    fair_min: int


class BookingOut(BaseModel):
    deal_id: str
    title: str
    date: str
    start_time: str
    end_time: str
    price: float
    worker_name: str
    customer_name: str
    address: str


# --- app factory ------------------------------------------------------------------


def create_app(
    db_path: str | None = None,
    agent: AgentFn = run_agent,
    use_llm: bool | None = None,
    expiry_interval: float | None = 60.0,
    offline: bool | None = None,
) -> FastAPI:
    """Build the API. Tests pass a temp db path, a fake agent and no expiry thread."""

    state: dict[str, Any] = {
        "db_path": db_path or DEFAULT_DB_PATH,
        "agent": agent,
        "use_llm": use_llm,
        "offline": (os.environ.get("DEMO_OFFLINE", "0") == "1") if offline is None else offline,
        "expiry_interval": expiry_interval,
        "stop": threading.Event(),
        "threads": [],
    }

    def open_db() -> Database:
        db = Database(state["db_path"])
        db.init_schema()
        return db

    def expiry_loop() -> None:
        while not state["stop"].wait(state["expiry_interval"]):
            try:
                db = open_db()
                try:
                    expire_and_offer_standby(db)
                finally:
                    db.close()
            except Exception:  # noqa: BLE001
                log.exception("expiry check failed")

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        open_db().close()
        if state["expiry_interval"]:
            t = threading.Thread(target=expiry_loop, name="expiry", daemon=True)
            t.start()
            state["threads"].append(t)
        yield
        state["stop"].set()

    app = FastAPI(title="Poori Dihari API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
    app.state.settings = state

    def get_db() -> Iterator[Database]:
        db = open_db()
        try:
            yield db
        finally:
            db.close()

    def use_llm_flag() -> bool:
        return llm_available() if state["use_llm"] is None else bool(state["use_llm"])

    # --- background negotiation ------------------------------------------------------

    def start_negotiation(mode: str, target_id: str) -> RunStarted:
        db = open_db()   # the thread owns this connection
        if state["offline"]:
            run_id = db.insert_run("worker_initiated" if mode == "worker" else "customer_initiated", initiator=target_id)

            def replay() -> None:
                try:
                    replay_cached_run(db, mode, run_id)
                finally:
                    db.close()

            t = threading.Thread(target=replay, name=f"replay-{run_id}", daemon=True)
            t.start()
            state["threads"].append(t)
            return RunStarted(run_id=run_id, mode=mode, status="running", offline_replay=True)

        neg = prepare_negotiation(mode, target_id, db=db, agent=state["agent"], use_llm=use_llm_flag())

        def work() -> None:
            try:
                neg.execute(target_id)
                # Only AI runs are cached, so a rules-only run never replaces a saved AI run.
                if neg.use_llm and (db.get_run(neg.run_id) or {}).get("status") == "done":
                    save_cached_run(db, neg.run_id, mode)
            finally:
                db.close()

        t = threading.Thread(target=work, name=f"run-{neg.run_id}", daemon=True)
        t.start()
        state["threads"].append(t)
        return RunStarted(run_id=neg.run_id, mode=mode, status="running")

    # --- endpoints -----------------------------------------------------------------------

    @app.get("/health", response_model=HealthOut)
    def health() -> HealthOut:
        return HealthOut(status="ok", llm=llm_available(), offline_demo=state["offline"], db=state["db_path"])

    @app.get("/people", response_model=PeopleOut)
    def people(db: Database = Depends(get_db)) -> PeopleOut:
        """Public names for the demo's person switcher. No private limits."""
        return PeopleOut(
            workers=[Person(id=w["id"], name=w["name"], area=w["area"]) for w in db.list_workers()],
            customers=[Person(id=c["id"], name=c["name"], area=c["area"]) for c in db.list_customers()],
        )

    @app.get("/fair-price", response_model=FairPriceOut)
    def fair_price(hours: float = Query(..., gt=0, le=12),
                   skill: Literal["unskilled", "helper", "skilled"] = Query(...),
                   hardship: list[Hardship] = Query([])) -> FairPriceOut:
        """Live quote for the post-a-job form. Travel is added later, per worker."""
        return FairPriceOut(fair_min=fair_min(hours, skill, hardship))

    @app.get("/bookings", response_model=list[BookingOut])
    def bookings(user: str = Query(..., pattern=r"^(worker|customer):.+"),
                 db: Database = Depends(get_db)) -> list[BookingOut]:
        """Booked deals for one person. The address appears only once a deal is booked (rule 8)."""
        side, _, person_id = user.partition(":")
        rows = db.list_deals(status="booked", **{f"{side}_id": person_id})
        out = []
        for d in rows:
            job, worker = db.get_job(d["job_id"]) or {}, db.get_worker(d["worker_id"]) or {}
            customer = db.get_customer(d["customer_id"]) or {}
            out.append(BookingOut(deal_id=d["id"], title=job.get("description", "Job"), date=d["date"],
                                  start_time=d["start_time"], end_time=d["end_time"], price=d["price"],
                                  worker_name=worker.get("name", ""), customer_name=customer.get("name", ""),
                                  address=customer.get("address") or customer.get("area") or ""))
        return out

    @app.post("/demo/reset", response_model=ResetOut)
    def demo_reset(db: Database = Depends(get_db)) -> ResetOut:
        reset(db)
        return ResetOut(workers=db.count("workers"), customers=db.count("customers"),
                        jobs=db.count("jobs"), schedule=db.count("schedule"))

    @app.post("/workers/{worker_id}/availability", response_model=WorkerOut)
    def set_availability(worker_id: str, body: AvailabilityIn, db: Database = Depends(get_db)) -> WorkerOut:
        if db.get_worker(worker_id) is None:
            raise HTTPException(404, f"unknown worker {worker_id}")
        fields = {k: v for k, v in body.model_dump(exclude_none=True).items()}
        if "free_slots" in fields:
            fields["free_slots"] = [s if isinstance(s, dict) else s.model_dump() for s in body.free_slots or []]
        if fields:
            db.update_worker(worker_id, **fields)
        return WorkerOut(**db.get_worker(worker_id))

    @app.post("/jobs", response_model=JobOut, status_code=201)
    def post_job(body: JobIn, db: Database = Depends(get_db)) -> JobOut:
        customer = db.get_customer(body.customer_id)
        if customer is None:
            raise HTTPException(404, f"unknown customer {body.customer_id}")
        if body.max_fee < body.offer:
            raise HTTPException(422, "max_fee must be at least the offer")
        if not body.flexible and not (body.date and body.start_time):
            raise HTTPException(422, "date and start_time are required unless the job is flexible")
        job = body.model_dump()
        job.update({
            "id": new_id("job"),
            "area": body.area or customer["area"],
            "lat": body.lat if body.lat is not None else customer.get("lat"),
            "lon": body.lon if body.lon is not None else customer.get("lon"),
            "tools_provided": int(body.tools_provided), "flexible": int(body.flexible),
            "female_worker": int(body.female_worker),
        })
        job["end_time"] = end_time_of(job) if job.get("start_time") else None
        db.insert_job(job)
        verdict = referee.check_job_safety(referee.job_text_for_safety(job), use_llm=use_llm_flag())
        if verdict["flag"]:
            db.update_job(job["id"], status="held")
            db.log_message({"run_id": "intake", "from": "referee", "to": f"customer:{body.customer_id}",
                            "type": "system", "job_id": job["id"], "status": "blocked",
                            "text": f"Job {job['id']} held for NGO review: {verdict['reason']}."})
        saved = db.get_job(job["id"])
        saved["fair_min"] = fair_min(saved["hours"], saved["skill_level"], saved["hardship"] or [])
        return JobOut(**saved, safety=SafetyOut(**verdict))

    @app.post("/jobs/from-photo", response_model=DraftOut)
    async def job_from_photo(image: UploadFile = File(...), note: str = Form("")) -> DraftOut:
        data = await image.read()
        if not data:
            raise HTTPException(422, "empty image")
        if len(data) > 8 * 1024 * 1024:
            raise HTTPException(413, "image larger than 8 MB")
        draft = scope_job(data, note) if use_llm_flag() else scope_job(data, note, ask=lambda *a, **k: None)
        return DraftOut(**draft)

    @app.post("/agents/run-night", response_model=RunStarted, status_code=202)
    def run_night(worker_id: str = Query(...), db: Database = Depends(get_db)) -> RunStarted:
        if db.get_worker(worker_id) is None:
            raise HTTPException(404, f"unknown worker {worker_id}")
        return start_negotiation("worker", worker_id)

    @app.post("/agents/run-job/{job_id}", response_model=RunStarted, status_code=202)
    def run_job(job_id: str, db: Database = Depends(get_db)) -> RunStarted:
        job = db.get_job(job_id)
        if job is None:
            raise HTTPException(404, f"unknown job {job_id}")
        if job["status"] != "open":
            raise HTTPException(409, f"job {job_id} is {job['status']}")
        return start_negotiation("job", job_id)

    @app.get("/agents/status", response_model=RunStatus)
    def run_status(run_id: str = Query(...), db: Database = Depends(get_db)) -> RunStatus:
        run = db.get_run(run_id)
        if run is None:
            raise HTTPException(404, f"unknown run {run_id}")
        return RunStatus(**run, deals=[DealOut(**d) for d in db.list_deals(run_id=run_id)])

    @app.get("/agents/log", response_model=LogOut)
    def run_log(run_id: str = Query(...), viewer: str = Query(..., pattern=r"^(worker|customer):.+"),
                after: str | None = Query(None), db: Database = Depends(get_db)) -> LogOut:
        run = db.get_run(run_id)
        if run is None:
            raise HTTPException(404, f"unknown run {run_id}")
        messages = db.get_log(run_id, viewer=viewer)
        if after:
            ids = [m["id"] for m in messages]
            if after in ids:
                messages = messages[ids.index(after) + 1:]
            else:
                messages = [m for m in messages if m["created_at"] > after]
        return LogOut(run_id=run_id, viewer=viewer, run_status=run["status"],
                      messages=[MessageOut(**m) for m in messages],
                      last_id=messages[-1]["id"] if messages else (after or None))

    @app.get("/notifications", response_model=list[NotificationOut])
    def notifications(user: str = Query(..., pattern=r"^(worker|customer):.+"),
                      status: str | None = Query(None), db: Database = Depends(get_db)) -> list[NotificationOut]:
        expire_and_offer_standby(db)
        return [NotificationOut(**n) for n in db.list_notifications(user_id=user, status=status)]

    @app.post("/deals/{deal_id}/confirm", response_model=ConfirmOut)
    def confirm_deal(deal_id: str, body: ConfirmIn, db: Database = Depends(get_db)) -> ConfirmOut:
        try:
            result = deals_mod.confirm(db, deal_id, body.user, body.answer)
        except deals_mod.DealError as exc:
            raise HTTPException(409, str(exc)) from exc
        except referee.SlotClash as exc:
            raise HTTPException(409, f"slot already taken: {exc}") from exc
        return ConfirmOut(
            deal=DealOut(**result["deal"]), booked=result["booked"], address=result["address"],
            waiting_for=result["waiting_for"],
            standby_offered=DealOut(**result["standby_offered"]) if result["standby_offered"] else None,
            cancelled=result["cancelled"],
        )

    @app.post("/deals/{deal_id}/cancel", response_model=CancelOut)
    def cancel_deal(deal_id: str, body: CancelIn, db: Database = Depends(get_db)) -> CancelOut:
        try:
            result = deals_mod.cancel(db, deal_id, body.user, body.reason,
                                      replan=lambda worker_id: start_negotiation("worker", worker_id).run_id)
        except deals_mod.DealError as exc:
            raise HTTPException(409, str(exc)) from exc
        return CancelOut(deal=DealOut(**result["deal"]), replan_run_id=result["replan_run_id"],
                         short_by=result["short_by"])

    @app.get("/workers/{worker_id}/plan", response_model=PlanOut)
    def worker_plan(worker_id: str, date: str | None = Query(None), db: Database = Depends(get_db)) -> PlanOut:
        worker = db.get_worker(worker_id)
        if worker is None:
            raise HTTPException(404, f"unknown worker {worker_id}")
        date = date or demo_dates()[0]
        total = db.worker_confirmed_total(worker_id, date)
        pending = [d for d in db.list_deals(worker_id=worker_id, status="pending") if d.get("date") == date]
        return PlanOut(worker_id=worker_id, date=date, daily_target=float(worker.get("daily_target") or 0),
                       confirmed_total=total, gap=max(float(worker.get("daily_target") or 0) - total, 0),
                       jobs=db.worker_schedule(worker_id, date), pending_deals=[DealOut(**d) for d in pending])

    @app.get("/workers/{worker_id}/hunar", response_model=HunarOut)
    def worker_hunar(worker_id: str, db: Database = Depends(get_db)) -> HunarOut:
        w = db.get_worker(worker_id)
        if w is None:
            raise HTTPException(404, f"unknown worker {worker_id}")
        return HunarOut(worker_id=w["id"], name=w["name"], level=w["skill_level"], skills=w.get("skills") or [],
                        learning=w.get("learning"), jobs_done=int(w.get("jobs_done") or 0),
                        rating=float(w.get("rating") or 0), verified=bool(w.get("verified")), tools=w.get("tools") or [])

    @app.get("/", include_in_schema=False)
    def home() -> FileResponse:
        """The phone app prototype (scripted agents, sample data)."""
        return FileResponse(FRONTEND_FILE, media_type="text/html")

    # The live screen, connected to this API.
    app.mount("/live", StaticFiles(directory=WEB_DIR, html=True), name="live")

    return app


app = create_app()
