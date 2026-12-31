// The real backend. Same contract as mock.ts, but every answer comes from backend/phone_app.py and its database.
// `npm run connected` builds the app with this file in place of mock.ts.
import { addDays, atHour, BUSY, dayStart, nowOf, ringDay, sameDay } from '../when'
import { termsIn } from './terms'
import { usualFor as sampleUsual, WORKERS, workerById } from './mock'
import type { Addon, AgentReply, Backend, FeedItem, Job, Quote, State, Terms, Trade } from './types'

export { ADDONS, safetyFor, workerById } from './mock'
export const CONNECTED: boolean = true
/** Nothing here is scripted, so no job is a sample. */
export const isSample = (_jobId: string) => false
/** The fair-pay rule pays every job for at least two hours. */
export const MIN_HOURS: number = 2
export const usualFor = (t: Trade) => ({ ...sampleUsual(t), guess: Math.max(2, sampleUsual(t).guess) })

export interface LogLine { id: string; from: string; to: string; type: string; price: number | null; text: string; round: number; source: 'claude' | 'rules' | null; tools: { name: string; result: unknown }[] }
interface Server { epoch: number; ai: boolean; log: LogLine[]; quotes: Record<string, Quote>; workers: { id: string; km: number; rating: number; jobsDone: number }[] }
type Reply = State & { server: Server }

const ME = 'akram'
const EMPTY: State = {
  home: { area: 'johar', detail: '' }, skip: 0, online: false, me: { verified: true, target: 1800, trade: 'paint', available: true, isNew: false, jobsDone: 0, terms: null },
  customers: { Sana: { rating: 4.7, ratings: 0, jobs: 0, paysOnTime: true, look: 4 } }, jobs: [], talks: [], nearby: [], workerFeed: [], customerFeed: [],
}
let state: State = EMPTY
let server: Server = { epoch: -1, ai: false, log: [], quotes: {}, workers: [] }
let last: Reply | null = null
let reachable = false
let wanted = true // the demo's "turn internet off" button
let raw = ''
const live = { worker: false, customer: false }
const photos: Record<string, string> = {}
const subs = new Set<() => void>()

// --- acting out the talk -------------------------------------------------------------
// The server sends what the agents have really said so far. The screens show it one step at a time, so a person can follow it.
interface Scene { shown: number; shaken: boolean; worker: string; run: string; due: number }
const scenes: Record<string, Scene> = {}
const TOPIC = 2000, BID = 1500, SHAKE = 2200

/** Moves every talk one step on when it is time. */
function tick() {
  if (!last) return
  const t = Date.now()
  for (const j of last.jobs) {
    if (!['talking', 'offer'].includes(j.phase)) { delete scenes[j.id]; continue }
    const run = `${j.refused.join()}`
    let s = scenes[j.id]
    if (!s || s.run !== run) s = scenes[j.id] = { shown: 0, shaken: !j.mine, // Akram has already watched the talk with other customers
      worker: j.workerId, run, due: t + 900 }
    if (s.worker !== j.workerId) { s.worker = j.workerId; s.shown = Math.min(s.shown, j.topics.length); s.shaken = false }
    if (t < s.due || (!j.mine && j.phase === 'offer')) continue
    const all = j.topics.length + j.bids.length
    const ready = j.phase === 'offer' ? all : Math.max(Math.min(all, j.topics.length), all - 1) // hold back the newest price until we know whether it was the last
    if (s.shown < ready) { s.shown++; s.due = t + (s.shown === all ? SHAKE : s.shown <= j.topics.length ? TOPIC : BID) }
    else if (j.phase === 'offer' && !s.shaken) s.shaken = true
  }
  publish()
}

/** What the screens may show now: an agreed job still looks like a talk until its handshake has been seen. */
function publish() {
  if (!last) return
  const hidden = new Set<string>()
  const jobs = last.jobs.map((j): Job => {
    const s = scenes[j.id]; const photo = photos[j.id]
    if (!s) return { ...j, photo, shown: j.topics.length + j.bids.length }
    if (j.phase === 'offer' && s.shaken) return { ...j, photo, shown: j.topics.length + j.bids.length, shaken: true }
    hidden.add(j.id)
    return { ...j, photo, phase: 'talking', shown: s.shown, workerYes: false, customerYes: false, hours: 0, price: 0, scouts: j.scouts.map(x => (x.status === 'best' || (x.status === 'no' && !x.no) ? { ...x, status: 'talking' as const } : x)) }
  })
  const news = (list: FeedItem[]) => list.filter(e => !(e.jobId && hidden.has(e.jobId) && ['best_job', 'worker_found', 'booked'].includes(e.kind)))
  const next: State = {
    ...last, jobs, online: wanted && reachable, workerFeed: news(last.workerFeed), customerFeed: news(last.customerFeed),
    talks: last.talks.map(x => (hidden.has(x.id) ? { ...x, status: 'talking' as const, top: false } : x)),
  }
  delete (next as Partial<Reply>).server
  const now = JSON.stringify([next, server.log.length, server.log.at(-1)?.id, server.ai])
  if (now === raw) return
  raw = now; state = next
  subs.forEach(f => f())
}

// --- talking to the server -------------------------------------------------------------
const post = async <T,>(path: string, body: unknown): Promise<T | null> => {
  try {
    const r = await fetch(`/app/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return r.ok ? await r.json() : null
  } catch { return null }
}
let asking: Promise<void> | null = null
async function read() {
  try {
    const r = await fetch(`/app/state?worker=${+live.worker}&customer=${+live.customer}`)
    if (!r.ok) throw new Error()
    const x: Reply = await r.json()
    reachable = true
    if (x.server.epoch !== server.epoch) for (const k of Object.keys(scenes)) delete scenes[k]
    server = x.server; last = x
    for (const w of x.server.workers) { const mine = WORKERS.find(y => y.id === w.id); if (mine) Object.assign(mine, { km: w.km, rating: w.rating, jobsDone: w.jobsDone }) }
  } catch { reachable = false; if (state === EMPTY) return }
  tick()
}
const refresh = () => (asking ??= read().finally(() => { asking = null }))
const act = async (what: string, more: object = {}) => { await post('act', { do: what, ...more }); await read() }

/** Reads a few words by itself, for when AI is off or slow. */
function simple(who: 'worker' | 'customer', words: string): AgentReply {
  const w = words.toLowerCase().replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6F0)).replace(/(\d),(\d)/g, '$1$2')
  const num = Number(w.match(/\d{3,5}/)?.[0] ?? 0)
  if (who === 'worker') {
    if (/shart|\bterms?\b|\bcondition|شرط|शर्त/.test(w)) return { kind: 'terms' }
    if (/sitar|\bstars?\b|rating|ستار/.test(w)) return { kind: 'rating' }
    if (/nahi+n? chah|chh?utti|day off|\boff\b|don.?t want|no work|نہیں چاہ|چھٹی/.test(w)) return { kind: 'off' }
    if (num >= 500 && num <= 10000) return { kind: 'target', amount: num }
    if (/kitn|how much|earn|kama|کتن|کما/.test(w)) return { kind: 'earned' }
    if (/best|offer|good|ach+[ai]|behtar|اچھا|بہتر|آفر/.test(w)) return { kind: 'best' }
    return { kind: /kaam|\bwork|\bjob|کام/.test(w) ? 'on' : 'unclear' }
  }
  const trades: [Trade, RegExp][] = [
    ['tap', /\bnal\b|\bnalk|pipe|\btap\b|leak|plumb|\bpaani|نل|پانی|پائپ|پلمبر/], ['electric', /bijli|\blight|electric|\bwir|pankha|\bfan\b|بجلی|پنکھ|لائٹ/],
    ['wood', /lakri|darwaz|\bwood|\bdoor|carpent|لکڑی|درواز/], ['brick', /\beent|mistri|brick|mason|اینٹ|مستری/],
    ['labour', /mazdoor|saam?an|labour|loading|furniture|مزدور|سامان/], ['paint', /paint|\brang|deewar|diwar|\bwall|رنگ|دیوار/],
  ]
  const trade = trades.find(([, r]) => r.test(w))?.[0]
  if (trade) {
    const day = addDays(dayStart(nowOf(state)), /parson|day after|پرسوں/.test(w) ? 2 : /\baaj\b|today|آج/.test(w) ? 0 : 1)
    const m = w.match(/(\d{1,2})(?::(\d{2}))?\s*(?:[ap]m\b|baj|o.?clock|بج)/)
    const early = /subah|morning|\d\s*am\b|صبح/.test(w)
    const h = m ? (+m[1] % 12) + (early || +m[1] % 12 >= 7 ? 0 : 12) : early ? 9 : /shaa?m|evening|شام/.test(w) ? 17 : 14
    const at = atHour(day, h, m?.[2] ? Math.min(59, +m[2]) : 0)
    return { kind: 'draft', trade, addons: usualFor(trade).addons, at: at > nowOf(state) ? at : atHour(addDays(day, 1), h), note: /akel|alone|baad|later|اکیل|بعد/.test(w) ? words : '' }
  }
  return { kind: /agent|status|kahan|kya hua|where|doing|happen|\bjob|kaam|ایجنٹ|کہاں|کیا ہوا|کام/.test(w) ? 'status' : 'unclear' }
}
/** Fills the answer in with real numbers from the database, and does what was asked. */
function answer(who: 'worker' | 'customer', r: AgentReply): AgentReply {
  const sum = state.jobs.filter(j => j.workerId === ME && BUSY.includes(j.phase) && sameDay(j.at, ringDay(state, ME))).reduce((a, j) => a + j.price, 0)
  switch (r.kind) {
    case 'earned': return { kind: 'earned', amount: sum, need: state.me.target - sum }
    case 'rating': return { kind: 'rating', amount: workerById(ME).rating }
    case 'best': { const j = state.jobs.find(x => x.workerId === ME && x.phase === 'offer' && !x.workerYes); return j ? { kind: 'best', jobId: j.id, amount: j.rate } : { kind: 'no_best' } }
    case 'off': case 'on': backend.setAvailable(r.kind === 'on'); return r
    case 'target': act('target', { amount: r.amount }); return r
    case 'draft': { const u = usualFor(r.trade!); const addons = (r.addons ?? []) as Addon[]; return { ...r, guess: u.guess, addons, safety: u.safety } }
    case 'status': { const j = [...state.jobs].reverse().find(x => x.mine && !['paid', 'cancelled'].includes(x.phase)); return j ? { kind: 'status', jobId: j.id } : { kind: 'no_job' } }
    default: return r
  }
}
/** Phone photos are large; AI does not need every pixel. */
async function smaller(url: string): Promise<Blob> {
  const im = new Image(); im.src = url; await im.decode()
  const k = Math.min(1, 1280 / Math.max(im.width, im.height)); const c = document.createElement('canvas')
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height)
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('no picture'))), 'image/jpeg', 0.85))
}

/** For the panel that shows what the agents wrote. */
export const proof = () => ({ ai: server.ai, log: server.log, reachable })

export const backend: Backend & { demo: { live(p: Partial<typeof live>): void; reset(): void; jump(jobId?: string): void; setOnline(v: boolean): void; lowOffer(): void; anotherCustomer(): void } } = {
  get: () => state,
  subscribe: f => { subs.add(f); return () => subs.delete(f) },
  async askAgent(who, words) { return answer(who, (await post<AgentReply>('ask', { who, words, at: nowOf(state) })) ?? simple(who, words)) },
  async readPhoto({ sample, url }) {
    if (sample) { await new Promise(r => setTimeout(r, 1200)); return { trade: sample, ...usualFor(sample) } }
    try {
      const form = new FormData(); form.append('image', await smaller(url), 'photo.jpg')
      const r = await fetch('/app/photo', { method: 'POST', body: form }); const x: { trade: Trade | null; addons: Addon[] } = await r.json()
      if (r.ok && x.trade) return { trade: x.trade, addons: x.addons, guess: usualFor(x.trade).guess, safety: usualFor(x.trade).safety }
    } catch { /* not sure, so the customer picks */ }
    return { trade: null, guess: 2, addons: [], safety: [] }
  },
  quote: (trade, addons) => server.quotes[`${trade}:${(['ladder', 'tools', 'heavy', 'rubbish'] as Addon[]).filter(a => addons.includes(a)).join(',')}`] ?? { total: 0, lines: [] },
  reportLowOffer(amount, fair) { act('lowOffer', { amount, fair }) },
  async sendAgent({ photo, guess: _guess, ...r }) {
    const x = await post<Awaited<ReturnType<Backend['sendAgent']>>>('job', r)
    if (!x) { reachable = false; publish(); throw new Error('The server did not answer') }
    if (x.ok && photo) photos[x.jobId] = photo
    await read()
    return x
  },
  customerAnswer(job, yes, pay) { act('customerAnswer', { job, yes, pay }) },
  customerCancel(job) { act('customerCancel', { job }) },
  async customerPay(job, pay) { if (pay && pay !== 'cash') await new Promise(r => setTimeout(r, 1500)); await act('customerPay', { job, pay }) },
  review(job, stars) { act('review', { job, stars }) },
  repeat(job, every) { act('repeat', { job, every }) },
  setAvailable(yes) { act('setAvailable', { yes }) },
  async hearTerms(words, now, only) { return (await post<Terms>('hear', { words, now, only })) ?? termsIn(words, now, only) },
  setTerms(terms) {
    state = { ...state, me: { ...state.me, terms } }; subs.forEach(f => f()) // shown at once
    post('terms', terms).then(read)
  },
  setUpWorker() { /* signing up new workers is not connected */ },
  workerAnswer(job, yes, hours) { act('workerAnswer', { job, yes, hours }) },
  workerCancel(job) { act('workerCancel', { job }) },
  workerArrived(job) { act('workerArrived', { job }) },
  workerFinished(job) { act('workerFinished', { job }) },
  rateCustomer(job, stars) { act('rateCustomer', { job, stars }) },
  workerGotCash(job, yes) { act('workerGotCash', { job, yes }) },
  demo: {
    live(p) { Object.assign(live, p); refresh() },
    reset() { for (const k of Object.keys(photos)) delete photos[k]; act('reset') },
    jump(job) { act('jump', { job }) },
    setOnline(v) { wanted = v; publish() },
    lowOffer() { /* real offers only */ },
    anotherCustomer() { /* real customers only */ },
  },
}

refresh()
setInterval(refresh, 1000)
setInterval(tick, 300)
