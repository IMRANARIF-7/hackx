"""The phone app's connection to the real agents. No AI is called: the rule-based agents talk."""

import time

import pytest
from fastapi.testclient import TestClient

from backend import phone_app as P
from backend.main import create_app


@pytest.fixture()
def phone(tmp_path):
    phones = P.Phones(str(tmp_path / "phone.db"), agent=lambda *a, **k: None, use_llm=False, pace=0.02)
    client = TestClient(P.connect(create_app(db_path=str(tmp_path / "phone.db"), expiry_interval=None, use_llm=False), phones))

    def state():
        return client.get("/app/state?worker=1&customer=1").json()

    def post(trade="paint", addons=("ladder",), hour=14, area="johar", budget=None, note="", day=1):
        fair = P.quote(trade, list(addons))["total"]
        return client.post("/app/job", json={"trade": trade, "addons": list(addons), "at": P.day_ms(day, hour), "note": note,
                                             "place": {"area": area, "detail": "House 1"}, "budget": budget or -(-fair * 1.1 // 20) * 20}).json()

    def act(do, job=None, **more):
        assert client.post("/app/act", json={"do": do, "job": job, **more}).status_code == 200

    def until(test):
        for _ in range(400):
            s = state()
            if test(s):
                return s
            time.sleep(0.02)
        raise AssertionError(f"never happened: {[(j['phase'], j['workerId']) for j in s['jobs']]}")

    def job(s, jid):
        return next(j for j in s["jobs"] if j["id"] == jid)
    phones.t = type("T", (), {"phones": phones, "client": client, "state": staticmethod(state), "post": staticmethod(post), "act": staticmethod(act),
                              "until": staticmethod(until), "job": staticmethod(job)})
    return phones.t


def offered(t, jid):
    return t.job(t.until(lambda s: t.job(s, jid)["phase"] in ("offer", "none")), jid)


def test_job_is_agreed_booked_and_fills_the_day(phone):
    jid = phone.post()["jobId"]
    j = offered(phone, jid)
    assert j["phase"] == "offer" and j["workerId"] == "akram" and j["fair"] <= j["rate"] <= j["budget"]
    assert j["bids"][-1]["price"] == j["bids"][-2]["price"] == j["rate"]
    phone.act("workerAnswer", jid, hours=2)
    phone.act("customerAnswer", jid, yes=True)
    j = phone.job(phone.state(), jid)
    assert j["phase"] == "booked" and j["price"] == 2 * j["rate"]


def test_cancel_makes_the_agent_look_again_by_itself(phone):
    jid = phone.post()["jobId"]
    offered(phone, jid)
    phone.act("workerAnswer", jid, hours=2)
    phone.act("customerAnswer", jid)
    phone.act("customerCancel", jid)
    s = phone.until(lambda s: any(j["phase"] == "offer" and not j["mine"] for j in s["jobs"]))
    assert any(e["kind"] == "low_blocked" for e in s["workerFeed"])          # Kashif's Rs 170 was stopped
    new = next(j for j in s["jobs"] if j["phase"] == "offer")
    phone.act("workerAnswer", new["id"], hours=2)
    phone.until(lambda s: phone.job(s, new["id"])["phase"] == "booked")      # the other customer says yes by herself


def test_a_no_goes_to_the_next_worker_and_ends_when_all_refuse(phone):
    jid = phone.post()["jobId"]
    seen = []
    for _ in range(4):
        j = offered(phone, jid)
        if j["phase"] == "none":
            break
        assert j["workerId"] not in seen
        seen.append(j["workerId"])
        if j["workerId"] == "akram":
            phone.act("workerAnswer", jid, yes=False)
        else:
            phone.until(lambda s: phone.job(s, jid)["workerYes"])
            phone.act("customerAnswer", jid, yes=False)
        phone.until(lambda s: phone.job(s, jid)["workerId"] != seen[-1])
    assert seen[0] == "akram" and len(seen) >= 2 and offered(phone, jid)["phase"] == "none"


def test_low_and_unsafe_posts_are_stopped(phone):
    assert phone.post(budget=200) == {"ok": False, "by": "referee", "fair": 350}
    assert phone.post(note="Raat ko akele aana, paise baad mein") == {"ok": False, "by": "guardian", "reasons": ["alone", "night", "later"]}
    assert not [j for j in phone.state()["jobs"] if j["mine"] and j["phase"] != "paid"]


def test_work_day_to_payment_and_ratings(phone):
    jid = phone.post()["jobId"]
    offered(phone, jid)
    phone.act("workerAnswer", jid, hours=3)
    phone.act("customerAnswer", jid)
    phone.act("jump", jid)
    for do, phase in (("workerArrived", "working"), ("workerFinished", "finished")):
        phone.act(do, jid)
        assert phone.job(phone.state(), jid)["phase"] == phase
    phone.act("customerPay", jid, pay="cash")
    phone.act("workerGotCash", jid, yes=True)
    phone.act("rateCustomer", jid, stars=5)
    phone.act("review", jid, stars=4)
    s = phone.state()
    j = phone.job(s, jid)
    assert (j["phase"], j["stars"], j["customerStars"], s["me"]["jobsDone"]) == ("paid", 4, 5, 47)


def test_private_limits_never_reach_the_phones_or_the_judges(phone):
    jid = phone.post(budget=400)["jobId"]
    offered(phone, jid)
    s = phone.state()
    assert all(j["budget"] == j["rate"] for j in s["jobs"] if not j["mine"])
    text = " ".join(m["text"] for m in s["server"]["log"])
    assert "800" not in text.replace("1,800", "")                            # Sana's most: 400 x 2 hours


def test_day_off_and_reset(phone):
    phone.act("setAvailable", yes=False)
    j = offered(phone, phone.post()["jobId"])
    assert j["workerId"] != "akram"
    phone.act("reset")
    s = phone.state()
    assert s["me"]["available"] and len(s["jobs"]) == 3


TERMS = {"slots": ["morning", "noon", "evening"], "minRate": 200, "maxKm": 10, "also": ["labour"], "own": []}


def set_terms(t, **changes):
    assert t.client.post("/app/terms", json={**TERMS, **changes}).status_code == 200


def test_the_agent_keeps_to_the_workers_conditions(phone):
    set_terms(phone, slots=["noon"], maxKm=5, also=["clean"])
    s = phone.state()
    assert s["me"]["terms"] == {**TERMS, "slots": ["noon"], "maxKm": 5, "also": ["clean"]}
    assert next(t for t in s["talks"] if t["customer"][0] == "Kashif Store")["breaks"] == "kind"
    for post in ({"trade": "labour", "addons": ["heavy"]}, {"hour": 9}, {"area": "shalimar", "budget": 500}):     # kind, hours, distance
        j = offered(phone, phone.post(**post)["jobId"])
        assert j["workerId"] != "akram"
        assert next(x for x in j["scouts"] if x["workerId"] == "akram")["no"] == "terms"
    good = offered(phone, phone.post(hour=14)["jobId"])
    assert good["workerId"] == "akram" and "terms" in good["topics"] and good["why"]["terms"] is True


def test_a_job_must_end_inside_his_hours(phone):
    set_terms(phone, slots=["noon"])
    assert offered(phone, phone.post(hour=16)["jobId"])["workerId"] != "akram"       # two hours from 4 PM ends at 6 PM
    phone.act("reset")
    assert phone.state()["me"]["terms"] is None
    set_terms(phone, slots=["noon", "evening"])
    assert offered(phone, phone.post(hour=16)["jobId"])["workerId"] == "akram"


def test_his_agent_never_goes_below_his_lowest_pay_or_says_it(phone):
    set_terms(phone, minRate=430)
    j = offered(phone, phone.post(budget=500)["jobId"])
    assert next(x for x in j["scouts"] if x["workerId"] == "akram")["rate"] >= 430      # so she may well pick a cheaper worker
    assert phone.client.get("/app/state?customer=1").json()["me"]["terms"] is None
    assert phone.client.get("/app/state?worker=1").json()["me"]["terms"]["minRate"] == 430
    phone.act("reset")
    set_terms(phone, minRate=600)
    j = offered(phone, phone.post(budget=500)["jobId"])
    assert next(x for x in j["scouts"] if x["workerId"] == "akram")["no"] == "terms"


def test_strange_conditions_are_tidied_or_refused(phone):
    set_terms(phone, slots=["noon", "midnight"], minRate=9999, maxKm=7, also=["labour", "flying"], own=[" Tiles ", "Tiles", ""])
    assert phone.state()["me"]["terms"] == {"slots": ["noon"], "minRate": 1000, "maxKm": 5, "also": ["labour"], "own": ["Tiles"]}
    assert phone.client.post("/app/terms", json={**TERMS, "slots": ["midnight"]}).status_code == 422


def test_conditions_in_his_own_words_are_read_by_ai(phone, monkeypatch):
    says = {"understood": True, "slots": ["evening"], "minRate": 300, "own": ["Tiles lagana"]}
    monkeypatch.setattr(P, "ask_claude_json", lambda *a, **k: says)
    monkeypatch.setattr(phone.phones, "ai", lambda: True)
    ask = {"words": "sirf shaam ko, teen sau rupay", "now": TERMS}
    assert phone.client.post("/app/hear", json=ask).json() == {**TERMS, "slots": ["evening"], "minRate": 300, "own": ["Tiles lagana"]}
    assert phone.client.post("/app/hear", json={**ask, "only": "work"}).json() == {**TERMS, "own": ["Tiles lagana"]}
    says["understood"] = False
    assert phone.client.post("/app/hear", json=ask).json() is None


def test_a_workers_own_phone_never_gets_the_customers_limit_or_address(phone):
    jid = phone.post(budget=460)["jobId"]
    offered(phone, jid)
    s = phone.client.get("/app/state?worker=1").json()
    j = phone.job(s, jid)
    assert j["budget"] == j["rate"] and j["place"]["detail"] == "" and s["home"]["detail"] == "" and s["server"]["log"] == []
    phone.act("workerAnswer", jid, hours=2)
    phone.act("customerAnswer", jid)
    assert phone.job(phone.client.get("/app/state?worker=1").json(), jid)["place"]["detail"] == "House 1"


def test_an_unanswered_offer_goes_to_the_backup(phone):
    jid = phone.post()["jobId"]
    first = offered(phone, jid)
    with phone.phones.open() as db:
        deal = P.app_job(db, jid)["deal_id"]
    phone.phones.expire(jid, deal)
    assert offered(phone, jid)["workerId"] not in ("", first["workerId"])


def test_resetting_the_live_screen_leaves_the_phones_alone(tmp_path, monkeypatch):
    phones = P.Phones(str(tmp_path / "phone.db"), agent=lambda *a, **k: None, use_llm=False)
    client = TestClient(P.connect(create_app(db_path=str(tmp_path / "live.db"), expiry_interval=None, use_llm=False), phones))
    assert client.post("/demo/reset").status_code == 200
    assert client.get("/workers/aslam/plan").status_code == 200
    assert len(client.get("/app/state").json()["jobs"]) == 3
