"use strict";
// Poori Dihari web app. Plain JavaScript that talks only to the FastAPI backend.
const $ = (id) => document.getElementById(id);
const form = $("job");
const state = { day: null, days: [], lang: "en", run: null, seen: new Set() };

const TEXT = {
  en: { worker: "Worker", find: "Find work for my free time", myday: "My day", hunar: "Hunar Card", today: "Today",
    tomorrow: "Tomorrow", of: (t) => `of ${t} target`, left: (g) => `${g} left to a full day`, full: "Full day reached",
    offer: "New job offer", yes: "Accept", no: "No", cancel: "Cancel", none: "No work booked yet.",
    jobs: "jobs done", rating: "rating", learning: "Learning", verified: "Verified",
    levels: { unskilled: "Mazdoor", helper: "Helper", skilled: "Karigar" } },
  ur: { worker: "مزدور", find: "میرے فارغ وقت کے لیے کام ڈھونڈیں", myday: "میرا دن", hunar: "ہنر کارڈ", today: "آج",
    tomorrow: "کل", of: (t) => `ہدف ${t}`, left: (g) => `پوری دیہاڑی میں ${g} باقی`, full: "پوری دیہاڑی مکمل",
    offer: "نیا کام", yes: "منظور", no: "نہیں", cancel: "منسوخ", none: "ابھی کوئی کام طے نہیں۔",
    jobs: "کام مکمل", rating: "ریٹنگ", learning: "سیکھ رہے ہیں", verified: "تصدیق شدہ",
    levels: { unskilled: "مزدور", helper: "ہیلپر", skilled: "کاریگر" } },
};
const t = () => TEXT[state.lang];
const rs = (n) => (state.lang === "ur" ? `${Math.round(n)} روپے` : `Rs ${Math.round(n)}`);
const rsEn = (n) => `Rs ${Math.round(n)}`;
const worker = () => `worker:${$("workerId").value}`;
const customer = () => `customer:${$("customerId").value}`;

// Builds elements with textContent, so text from users or agents is never run as HTML.
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

async function api(path, body, method) {
  const isForm = body instanceof FormData;
  const res = await fetch(path, {
    method: method || (body ? "POST" : "GET"),
    headers: body && !isForm ? { "Content-Type": "application/json" } : {},
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data.detail;
    throw new Error(Array.isArray(d) ? d.map((x) => x.msg).join(". ") : d || `Request failed (${res.status})`);
  }
  return data;
}
const q = (params) => new URLSearchParams(params).toString();

let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5000);
}
const guard = (fn) => async (...args) => {
  try { await fn(...args); } catch (e) {
    toast(e instanceof TypeError ? "Cannot reach the server. Is it running?" : e.message);
  }
};

function localDate(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ---------- worker ----------
async function drawWorker() {
  const id = $("workerId").value;
  const [plan, card, notes, booked] = await Promise.all([
    api(`/workers/${id}/plan?${q({ date: state.day })}`), api(`/workers/${id}/hunar`),
    api(`/notifications?${q({ user: worker(), status: "unread" })}`), api(`/bookings?${q({ user: worker() })}`)]);
  if (id !== $("workerId").value) return;
  $("earned").textContent = rs(plan.confirmed_total);
  $("target").textContent = t().of(rs(plan.daily_target));
  $("gap").textContent = plan.gap > 0 ? t().left(rs(plan.gap)) : t().full;
  $("fill").style.width = `${Math.min(100, (100 * plan.confirmed_total) / (plan.daily_target || 1))}%`;
  $("days").replaceChildren(...state.days.map((d, i) => {
    const b = el("button", { textContent: i ? t().tomorrow : t().today, onclick: guard(() => { state.day = d; return drawWorker(); }) });
    b.setAttribute("aria-pressed", d === state.day);
    return b;
  }));
  const address = Object.fromEntries(booked.map((b) => [b.deal_id, b.address]));
  $("plan").replaceChildren(...plan.jobs.map((j) => {
    const pay = el("span", { className: "pay" }, rs(j.price));
    if (j.deal_id) pay.append(el("br"), el("button", { className: "no", textContent: t().cancel, onclick: guard(() => cancel(j.deal_id, worker())) }));
    return el("li", {}, el("span", {}, el("b", { textContent: j.title }),
      `${j.start_time}-${j.end_time}, ${address[j.deal_id] || j.area || ""}`), pay);
  }));
  if (!plan.jobs.length) $("plan").append(el("li", { textContent: t().none }));
  $("hunar").replaceChildren(el("b", { textContent: `${card.name}: ${t().levels[card.level] || card.level}` }),
    el("div", { textContent: `${card.jobs_done} ${t().jobs}, ${t().rating} ${card.rating}${card.verified ? `, ${t().verified}` : ""}` }));
  if (card.learning) $("hunar").append(el("div", { textContent: `${t().learning}: ${card.learning}` }));
  drawOffers($("workerOffers"), notes, worker(), t());
}

function drawOffers(box, notes, user, words) {
  box.replaceChildren(...notes.filter((n) => n.deal_id).map((n) => el("div", { className: "offer" },
    el("b", { textContent: n.title.startsWith("Standby") ? `${words.offer} (standby)` : words.offer }),
    el("p", { textContent: n.body, dir: "auto" }),
    el("div", {},
      el("button", { className: "yes", textContent: words.yes, onclick: guard((e) => answer(e.target, n.deal_id, user, "yes")) }),
      el("button", { className: "no", textContent: words.no, onclick: guard((e) => answer(e.target, n.deal_id, user, "no")) })))));
}

// ---------- customer ----------
async function drawCustomer() {
  const who = customer();
  const [notes, booked] = await Promise.all([
    api(`/notifications?${q({ user: who, status: "unread" })}`), api(`/bookings?${q({ user: who })}`)]);
  if (who !== customer()) return;
  drawOffers($("customerOffers"), notes, who, { offer: "Worker found", yes: "Book", no: "No" });
  $("bookings").replaceChildren(...booked.map((b) => el("li", {},
    el("span", {}, el("b", { textContent: b.title }), `${b.worker_name}, ${b.date} ${b.start_time}-${b.end_time}`),
    el("span", { className: "pay" }, rsEn(b.price), el("br"),
      el("button", { className: "no", textContent: "Cancel", onclick: guard(() => cancel(b.deal_id, who)) })))));
  if (!booked.length) $("bookings").append(el("li", { textContent: "No bookings yet." }));
}

const refresh = () => Promise.all([drawWorker(), drawCustomer()]);

async function answer(button, dealId, user, reply) {
  button.parentElement.querySelectorAll("button").forEach((b) => { b.disabled = true; });
  try {
    const r = await api(`/deals/${dealId}/confirm`, { user, answer: reply });
    if (r.booked) toast(`Booked. Address shared: ${r.address}`);
    else if (r.standby_offered) { await showParties(r.standby_offered); toast("The standby option is being offered."); }
    else if (r.waiting_for) toast(`Saved. Waiting for the ${r.waiting_for} to answer.`);
    else toast("Declined.");
  } finally { await refresh(); }
}

async function cancel(dealId, user) {
  const r = await api(`/deals/${dealId}/cancel`, { user, reason: "plans changed" });
  await refresh();
  if (r.replan_run_id) { toast("Cancelled. The agent is looking for a replacement."); follow(r.replan_run_id, "talk"); }
  else toast("Cancelled.");
}

// ---------- agents talking ----------
function showTab(name) {
  document.querySelector("main").dataset.tab = name;
  document.querySelectorAll("nav button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === name));
}

async function showParties(deal) {
  $("workerId").value = deal.worker_id;
  $("customerId").value = deal.customer_id;
  if (state.days.includes(deal.date)) state.day = deal.date;
}

function follow(runId) {
  state.run = runId;
  clearLog();
  showTab("talk");
  $("talkState").textContent = "Agents are talking...";
  $("find").disabled = true;
  poll(runId);
}
function clearLog() { state.seen.clear(); $("log").replaceChildren(); }

async function drawLog() {
  if (!state.run) return;
  const run = state.run;
  const viewer = $("viewer").value === "worker" ? worker() : customer();
  const data = await api(`/agents/log?${q({ run_id: run, viewer })}`);
  if (run !== state.run || viewer !== ($("viewer").value === "worker" ? worker() : customer())) return;
  let added = false;
  for (const m of data.messages) {
    if (state.seen.has(m.id)) continue;
    state.seen.add(m.id);
    // Workers can also see referee messages meant for the customer; show only the blocks, not repeats.
    if (m.from === "referee" && m.to !== viewer && m.type !== "blocked") continue;
    added = true;
    const side = m.from.split(":")[0];
    const names = { worker: "Worker's agent", customer: "Customer's agent", referee: "Referee", platform: "Poori Dihari" };
    const price = m.price != null && side !== "platform" ? ` · Rs ${Math.round(m.price)}` : "";
    $("log").append(el("li", { className: `${side}${m.status === "blocked" ? " blocked" : ""}` },
      el("b", { textContent: `${m.status === "blocked" ? "Blocked: " : ""}${names[side] || side}${price}` }), m.text));
  }
  if (added) $("log").scrollTop = $("log").scrollHeight;
}

async function poll(runId) {
  let failures = 0;
  while (state.run === runId) {
    try {
      const s = await api(`/agents/status?${q({ run_id: runId })}`);
      await drawLog();
      failures = 0;
      if (s.status === "done" || s.status === "failed") {
        const pending = s.deals.find((d) => d.status === "pending");
        if (state.run !== runId) return;
        if (pending) {
          await showParties(pending);
          clearLog();
          await drawLog();
          $("talkState").textContent = `Deal ready at Rs ${Math.round(pending.price)}. Both people now decide.`;
        } else {
          $("talkState").textContent = s.status === "failed" ? "The run failed. Reset the demo and try again." : "No fair deal was found this time.";
        }
        $("find").disabled = false;
        await refresh();
        return;
      }
    } catch (e) {
      if (++failures >= 5) {
        $("talkState").textContent = "Lost contact with the server.";
        $("find").disabled = false;
        return;
      }
    }
    await new Promise((r) => setTimeout(r, 700));
  }
}

// ---------- post a job ----------
let quoteNo = 0;
const quote = guard(async () => {
  const n = ++quoteNo;
  const f = new FormData(form);
  if (!(f.get("hours") > 0)) return;
  const p = new URLSearchParams({ hours: f.get("hours"), skill: f.get("skill_level") });
  f.getAll("hardship").forEach((h) => p.append("hardship", h));
  const { fair_min: min } = await api(`/fair-price?${p}`);
  if (n !== quoteNo) return;
  $("fair").textContent = rsEn(min);
  if (!form.offer.dataset.edited) form.offer.value = min;
  if (!form.max_fee.dataset.edited) form.max_fee.value = min + 100;
});
form.addEventListener("change", (e) => { if (!["offer", "max_fee", "description"].includes(e.target.name) && e.target.id !== "photo") quote(); });
["offer", "max_fee"].forEach((n) => form[n].addEventListener("input", (e) => { e.target.dataset.edited = "1"; }));

form.addEventListener("submit", guard(async (e) => {
  e.preventDefault();
  const button = form.querySelector(".main");
  button.disabled = true;
  try {
    const f = new FormData(form);
    const job = await api("/jobs", {
      customer_id: $("customerId").value, description: f.get("description"), job_type: f.get("job_type"),
      date: f.get("date"), start_time: f.get("start_time"), skill_level: f.get("skill_level"),
      hours: Number(f.get("hours")), hardship: f.getAll("hardship"), offer: Number(f.get("offer")), max_fee: Number(f.get("max_fee")),
    });
    if (job.status === "held") { toast(`Held for NGO review: ${job.safety.reason}`); return; }
    $("viewer").value = "customer";
    follow((await api(`/agents/run-job/${job.id}`, null, "POST")).run_id);
  } finally { button.disabled = false; }
}));

$("photo").addEventListener("change", guard(async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const note = $("draft");
  note.hidden = false;
  note.textContent = "Reading the photo...";
  try {
    const body = new FormData();
    body.append("image", file);
    body.append("note", form.description.value);
    const d = await api("/jobs/from-photo", body);
    form.description.value = d.title;
    const type = { painting: "painting_helper", gardening: "garden" }[d.category] || d.category;
    form.job_type.value = [...form.job_type.options].some((o) => o.value === type) ? type : "other";
    form.skill_level.value = d.skill;
    form.hours.value = Math.min(12, Math.max(0.5, Math.round(d.hours * 2) / 2));
    form.querySelectorAll("[name=hardship]").forEach((c) => { c.checked = d.hardship.includes(c.value); });
    const warn = d.safety_flags.length ? ` Safety: ${d.safety_flags.join(", ")}.` : "";
    note.textContent = `${d.summary}${warn} Please check the details before posting.`;
    await quote();
  } catch (err) { note.hidden = true; throw err; }
}));

const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Speech) {
  $("mic").hidden = false;
  $("mic").onclick = () => {
    const s = new Speech();
    s.lang = "ur-PK";
    s.onresult = (e) => { form.description.value = e.results[0][0].transcript; };
    s.onerror = () => toast("Could not hear that. Please type instead.");
    s.onend = () => { $("mic").textContent = "Speak"; };
    $("mic").textContent = "Listening";
    s.start();
  };
}

// ---------- controls ----------
$("find").onclick = guard(async () => {
  $("find").disabled = true;
  try {
    $("viewer").value = "worker";
    follow((await api(`/agents/run-night?${q({ worker_id: $("workerId").value })}`, null, "POST")).run_id);
  } catch (e) { $("find").disabled = false; throw e; }
});
$("workerId").onchange = guard(async () => { if ($("viewer").value === "worker") { clearLog(); await drawLog(); } await drawWorker(); });
$("customerId").onchange = guard(async () => { if ($("viewer").value === "customer") { clearLog(); await drawLog(); } await drawCustomer(); });
$("viewer").onchange = guard(async () => { clearLog(); await drawLog(); });
document.querySelectorAll("nav button").forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });
$("reset").onclick = guard(async () => {
  await api("/demo/reset", null, "POST");
  state.run = null;
  state.day = state.days[0];
  clearLog();
  $("find").disabled = false;
  $("talkState").textContent = 'Tap "Find work" or post a job to start.';
  $("workerId").value = "aslam";
  $("customerId").value = "B";
  await refresh();
  toast("Demo reset.");
});
$("lang").onclick = guard(async () => {
  state.lang = state.lang === "en" ? "ur" : "en";
  $("worker").dir = state.lang === "ur" ? "rtl" : "ltr";
  $("worker").lang = state.lang;
  $("lang").textContent = state.lang === "ur" ? "English" : "اردو";
  document.querySelectorAll("[data-t]").forEach((n) => { n.textContent = t()[n.dataset.t]; });
  await drawWorker();
});

guard(async () => {
  state.days = [localDate(0), localDate(1)];
  state.day = state.days[0];
  form.date.value = state.days[1];
  const health = await api("/health");
  $("mode").textContent = health.offline_demo ? "Replaying a saved run" : health.llm ? "Claude agents" : "Rule-based agents (no API key)";
  let people = await api("/people");
  if (!people.workers.length) { await api("/demo/reset", null, "POST"); people = await api("/people"); }
  const options = (list) => list.map((p) => el("option", { value: p.id, textContent: `${p.name}, ${p.area}` }));
  $("workerId").replaceChildren(...options(people.workers));
  $("customerId").replaceChildren(...options(people.customers));
  $("workerId").value = "aslam";
  $("customerId").value = "B";
  await Promise.all([refresh(), quote()]);
  setInterval(() => { refresh().catch(() => {}); }, 5000);
})();
