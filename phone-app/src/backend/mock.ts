// A stand-in for the real backend. Every "AI" answer here is scripted.
import { addDays, atHour, BUSY, dayStart, MIN, nowOf, ringDay, sameDay } from '../when'
import type { Addon, AgentReply, Backend, Bid, Choice, FeedItem, HeardTerms, Job, PhotoReading, Quote, SafetyNote, Scout, State, Talk, Term, StopReason, Topic, Trade, WhyNot, WhyYes, Worker } from './types'

export const ME = 'akram'
/** server.ts says true. Screens use this to be honest about what is scripted. */
export const CONNECTED: boolean = false
export const MIN_HOURS: number = 1
export const proof = () => ({ ai: false, reachable: true, log: [] as import('./server').LogLine[] })

export const WORKERS: Worker[] = [
  { id: ME, name: ['Akram', 'Akram', 'اکرم'], trades: ['paint', 'labour'], jobsDone: 46, rating: 4.8, verified: true, km: 1.2, look: 0 },
  { id: 'naveed', name: ['Naveed', 'Naveed', 'نوید'], trades: ['paint', 'brick', 'labour'], jobsDone: 31, rating: 4.6, verified: true, km: 2.4, look: 1 },
  { id: 'yousaf', name: ['Yousaf', 'Yousaf', 'یوسف'], trades: ['tap'], jobsDone: 58, rating: 4.9, verified: true, km: 1.8, look: 2 },
  { id: 'bilal', name: ['Bilal', 'Bilal', 'بلال'], trades: ['electric'], jobsDone: 39, rating: 4.7, verified: true, km: 2.1, look: 3 },
  { id: 'imran', name: ['Imran', 'Imran', 'عمران'], trades: ['tap', 'electric'], jobsDone: 22, rating: 4.5, verified: true, km: 3.0, look: 1 },
  { id: 'rashid', name: ['Rashid', 'Rashid', 'راشد'], trades: ['labour', 'brick'], jobsDone: 64, rating: 4.7, verified: true, km: 1.5, look: 2 },
  { id: 'tariq', name: ['Tariq', 'Tariq', 'طارق'], trades: ['wood'], jobsDone: 27, rating: 4.6, verified: true, km: 2.7, look: 2 },
  { id: 'salman', name: ['Salman', 'Salman', 'سلمان'], trades: ['paint', 'brick', 'wood'], jobsDone: 18, rating: 4.5, verified: true, km: 5.2, look: 3 },
  { id: 'zahid', name: ['Zahid', 'Zahid', 'زاہد'], trades: ['tap', 'electric', 'wood'], jobsDone: 12, rating: 4.2, verified: true, km: 2.2, look: 0 },
]
/** What a worker asks compared with the fair price. Anyone not listed asks the fair price. */
const ASKS: Record<string, number> = { naveed: 1.15, rashid: 1.1, imran: 1.1, salman: 1.05, zahid: 1.05 }
export const workerById = (id: string) => WORKERS.find(w => w.id === id)!

const RATE: Record<Trade, number> = { paint: 250, tap: 300, electric: 300, labour: 180, brick: 280, wood: 280 }
const SKILL: Record<Trade, number> = { paint: 1.25, tap: 1.25, electric: 1.25, labour: 1, brick: 1.25, wood: 1.25 }
const ADDON: Record<Addon, number> = { ladder: 1.12, tools: 1.08, heavy: 1.15, rubbish: 1.1 }
export const ADDONS: Addon[] = ['ladder', 'tools', 'heavy', 'rubbish']

const READINGS: Record<Trade, Omit<PhotoReading, 'trade'>> = {
  paint: { guess: 2, addons: ['ladder'], safety: ['ladder', 'dust'] },
  tap: { guess: 1, addons: ['tools'], safety: ['water'] },
  electric: { guess: 2, addons: ['tools'], safety: ['power'] },
  labour: { guess: 4, addons: ['heavy'], safety: ['heavy'] },
  brick: { guess: 4, addons: ['rubbish'], safety: ['dust'] },
  wood: { guess: 2, addons: ['tools'], safety: ['dust'] },
}
export const safetyFor = (t: Trade, a: Addon[]): SafetyNote[] => {
  const s = new Set<SafetyNote>(READINGS[t].safety.filter(x => x !== 'ladder' && x !== 'heavy'))
  if (a.includes('ladder')) s.add('ladder')
  if (a.includes('heavy')) s.add('heavy')
  return [...s]
}
export const usualFor = (t: Trade) => READINGS[t]

const to5 = (n: number) => Math.round(n / 5) * 5
const to10 = (n: number) => Math.round(n / 10) * 10

function quote(trade: Trade, addons: Addon[]): Quote {
  const rate = RATE[trade]
  const lines: Quote['lines'] = [{ kind: 'base', amount: rate }]
  let total = rate
  const step = (kind: 'skill' | Addon, x: number) => {
    const next = to5(total * x)
    if (next > total) lines.push({ kind, amount: next - total })
    total = next
  }
  step('skill', SKILL[trade])
  for (const a of ADDONS) if (addons.includes(a)) step(a, ADDON[a])
  return { total, lines }
}

/** The Guardian: stops a post before any worker sees it. Night work is allowed; calling someone alone at night is not. */
export function guardian(note: string): StopReason[] {
  const n = note.toLowerCase()
  const r: StopReason[] = []
  const alone = /\bakel|\balone\b|اکیل/.test(n)
  if (alone) r.push('alone')
  if (alone && /\bnight\b|\braat\b|\bmidnight\b|رات/.test(n)) r.push('night')
  if (/\blater\b|\bbaad\b|\budhaa?r\b|بعد میں|ادھار/.test(n)) r.push('later')
  return r
}

const TRADE_WORDS: [Trade, RegExp][] = [
  ['tap', /\bnal\b|\bnalk|pipe|\btap\b|leak|plumb|\bpaani|نل|پانی|پائپ|پلمبر/], ['electric', /bijli|\blight|electric|\bwir|pankha|\bfan\b|بجلی|پنکھ|لائٹ/],
  ['wood', /lakri|darwaz|\bwood|\bdoor|carpent|لکڑی|درواز/], ['brick', /\beent|mistri|brick|mason|اینٹ|مستری/],
  ['labour', /mazdoor|saam?an|labour|loading|مزدور|سامان/], ['paint', /paint|\brang|deewar|diwar|\bwall|رنگ|دیوار/],
]
/** "kal subah 9:30 baje" -> a time. With no words for it: tomorrow, 2 PM. */
function whenIn(w: string) {
  const now = nowOf(state)
  const day = addDays(dayStart(now), /parson|day after|پرسوں/.test(w) ? 2 : /\baaj\b|today|آج/.test(w) ? 0 : 1)
  const m = w.match(/(\d{1,2})(?::(\d{2}))?\s*(?:[ap]m\b|baj|o.?clock|بج)/)
  const night = /raat|night|رات/.test(w); const late = night || /shaa?m|evening|dopa?h|afternoon|\d\s*pm\b|شام|دوپہر/.test(w); const early = /subah|morning|\d\s*am\b|صبح/.test(w)
  let h = early ? 9 : night ? 20 : /shaa?m|evening|شام/.test(w) ? 17 : 14
  if (m && +m[1] >= 1 && +m[1] <= 12) { const x = +m[1] % 12; h = early || (night && x < 5) ? x : late || x < 7 ? x + 12 : x }
  const at = atHour(day, h, m?.[2] ? Math.min(59, +m[2]) : 0)
  return at > now ? at : atHour(now, new Date(now).getHours() + 1)
}
/** The same words in Urdu, Hindi or English letters: phones write them differently. The second list is the opposite ("heavy"), which only counts with a "not". */
const TERM_WORDS: [Term, RegExp, RegExp?][] = [
  ['light', /hal[kc]+[aei]|\blight\b|\beasy\b|ہلک|हल्क/, /bh?aa?ri\b|wazan|\bheavy\b|بھاری|وزن|भारी|वज़न|वजन/],
  ['near', /qarr?ee?b|kare+b|nazdee?k|ghar ke paas|\bnear|\bclose\b|قریب|نزدیک|گھر کے پاس|करीब|क़रीब|नज़दीक|नजदीक|घर के पास/, /\bdoo?r\b|\bfar\b|دور|दूर/],
  ['short', /(kam|thor[aei]) gh?[aeu]n?t|short (hours|work|job)|few(er)? hours|(کم|تھوڑے) گھنٹ|(कम|थोड़े) घंट/, /(zyada|ziada|lamb[aei]) gh?[aeu]n?t|long hours|(زیادہ|لمبے) گھنٹ|(ज़्यादा|ज्यादा|लंबे) घंट/],
  ['pay', /d[ie]h?aa?r[ie]|(zyada|ziada|ach+[aei]) (pais|rate|raqam)|(more|good|better|high\w*) (money|pay|rate)|دیہاڑی|دہاڑی|(زیادہ|اچھے) پیس|दिहाड़ी|दिहाड़ी|(ज़्यादा|ज्यादा|अच्छे) पैस/, /kam pais|less money|low pay|کم پیس|कम पैस/],
  ['day', /(shaa?m|maghrib|andhera) (tak|se pehle)|(by|before) (evening|dark|night)|(شام|مغرب|اندھیرے) (تک|سے پہلے)|(शाम|मगरिब|अंधेरे) (तक|से पहले)/, /shaa?m|\braat|maghrib|evening|\bnight|شام|رات|مغرب|शाम|रात|मगरिब/],
  ['cash', /(usi|isi) din|foran|same day|on time|waqt par pais|اسی دن|فورا|وقت پر پیس|उसी दिन|फौरन/, /udhaa?r|\blate\b|ادھار|उधार/],
  ['stars', /ach+[aeiy]+ (customer|log|gah?a?k)|izzat|sitar|(good|nice|kind) (customer|people)|\bstars?\b|اچھے (گاہک|لوگ|کسٹمر)|عزت|ستار|अच्छे (ग्राहक|लोग|कस्टमर)|इज़्ज़त|इज्जत/],
  ['friday', /ju[mn]+[ae]|friday|جمع|जुम|शुक्रवार/],
]
const NOT = /\bnah?[iy]n?\b|\bna\b|\bmat\b|\bno\b|\bnot\b|n't\b|without|baghair|نہیں|نہ(?=\s|$)|مت(?=\s|$)|بغیر|नहीं|मत(?=\s|$)|बग़ैर|बिना/
/** Stands in for the language model: finds the worker's conditions in what they said. "Bhaari kaam bhi theek hai" takes light work off again. */
export function termsIn(said: string): HeardTerms {
  const w = said.toLowerCase().normalize('NFC'); const off = /hata|nikal|khatam|remove|cancel|ہٹا|نکال|ختم|हटा|निकाल|खत्म|ख़त्म/.test(w)
  const add: Term[] = []; const remove: Term[] = []
  for (const part of w.split(/[,،.۔]|\baur\b|\band\b|\blekin\b|\bbut\b|\sاور\s|\sلیکن\s|\sऔर\s|\sलेकिन\s/)) for (const [x, good, bad] of TERM_WORDS) {
    if (off && (good.test(part) || bad?.test(part))) remove.push(x)
    else if (!off && (good.test(part) || (bad?.test(part) && NOT.test(part)))) add.push(x)
    else if (!off && bad?.test(part)) remove.push(x)
  }
  return { add: [...new Set(add)], remove: remove.filter(x => !add.includes(x)), own: !add.length && !remove.length && !off && said.trim().split(/\s+/).length >= 3 ? said.trim() : undefined }
}
/** Stands in for the language model: looks for a few words. */
function understand(who: 'worker' | 'customer', words: string): AgentReply {
  const w = words.toLowerCase().replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6F0)).replace(/(\d),(\d)/g, '$1$2')
  const num = Number(w.match(/\d{3,5}/)?.[0] ?? 0)
  const rating = /sitar|\bstars?\b|rating|ستار/.test(w)
  if (who === 'worker') {
    if (/shart|\bterms?\b|\bcondition|شرط|शर्त/.test(w)) return { kind: 'terms' }
    const sum = state.jobs.filter(j => j.workerId === ME && BUSY.includes(j.phase) && sameDay(j.at, ringDay(state, ME))).reduce((a, j) => a + j.price, 0)
    if (/nahi+n? chah|chh?utti|day off|\boff\b|don.?t want|no work|نہیں چاہ|چھٹی/.test(w)) { backend.setAvailable(false); return { kind: 'off' } }
    if (num >= 500 && num <= 10000) { set(s => ({ me: { ...s.me, target: num } })); return { kind: 'target', amount: num } }
    if (/kitn|how much|earn|kama|کتن|کما/.test(w)) return { kind: 'earned', amount: sum, need: state.me.target - sum }
    if (rating) return state.me.isNew ? { kind: 'ngo' } : { kind: 'rating', amount: workerById(ME).rating }
    if (!state.me.verified) return { kind: 'ngo' }
    if (/best|offer|good|ach+[ai]|behtar|اچھا|بہتر|آفر/.test(w)) {
      const j = state.jobs.find(x => x.workerId === ME && x.phase === 'offer' && !x.workerYes)
      return j ? { kind: 'best', jobId: j.id, amount: j.rate } : { kind: 'no_best' }
    }
    if (/kaam|\bwork|\bjob|کام/.test(w)) { backend.setAvailable(true); return { kind: 'on' } }
    return { kind: 'unclear' }
  }
  const trade = TRADE_WORDS.find(([, r]) => r.test(w))?.[0]
  if (trade) return {
    kind: 'draft', trade, ...READINGS[trade], amount: num >= 100 && /ghant|hour|گھنٹ/.test(w) ? num : undefined, note: guardian(words).length ? words : '',
    at: whenIn(w),
  }
  if (/agent|status|kahan|kya hua|where|doing|happen|\bjob|kaam|ایجنٹ|کہاں|کیا ہوا|کام/.test(w)) {
    const j = [...state.jobs].reverse().find(x => x.mine && !['paid', 'cancelled'].includes(x.phase))
    return j ? { kind: 'status', jobId: j.id } : { kind: 'no_job' }
  }
  return { kind: 'unclear' }
}

const base = (): Omit<Job, 'id' | 'trade' | 'customer' | 'price' | 'rate' | 'fair' | 'budget' | 'at' | 'hours' | 'guess' | 'place' | 'km'> => ({
  addons: [], phase: 'booked', workerId: ME, refused: [], topics: [], bids: [], scouts: [], shown: 0, workerYes: true, customerYes: true,
  pay: 'cash', customerPaid: false, moneyMissing: false, stars: 0, customerStars: 0, repeat: null, mine: false,
})

const HOURS = 3600e3
/** The worker's jobs that are there from the start (j0, j1). */
export const isSample = (jobId: string) => /^j\d$/.test(jobId)
const fresh = (): State => ({
  skip: 0,
  home: { area: 'johar', detail: 'House 12, Block G' },
  online: true,
  me: { verified: true, target: 1800, trade: 'paint', available: true, isNew: false, jobsDone: 46, terms: [], ownTerms: [] },
  customers: {
    Sana: { rating: 4.7, ratings: 9, jobs: 9, paysOnTime: true, look: 4 },
    'Mr Hamid': { rating: 4.9, ratings: 21, jobs: 23, paysOnTime: true, look: 5 },
    Rubina: { rating: 4.6, ratings: 7, jobs: 8, paysOnTime: true, look: 6 },
    'Kashif Store': { rating: 3.9, ratings: 14, jobs: 16, paysOnTime: false, look: 7 },
    'Mrs Khan': { rating: 4.8, ratings: 12, jobs: 12, paysOnTime: true, look: 6 },
    Hina: { rating: null, ratings: 0, jobs: 0, paysOnTime: false, look: 6 },
  },
  jobs: [
    { ...base(), id: 'p1', trade: 'tap', at: atHour(addDays(Date.now(), -3), 9), guess: 1, hours: 1, place: { area: 'johar', detail: 'House 12, Block G' }, km: 1.8, customer: ['Sana', 'Sana', 'ثنا'], rate: 450, price: 450, fair: 405, budget: 500, workerId: 'yousaf', phase: 'paid', customerPaid: true, stars: 5, customerStars: 5, repeat: 'no', mine: true },
    { ...base(), id: 'j0', trade: 'paint', at: atHour(addDays(Date.now(), 1), 7), guess: 2, hours: 2, place: { area: 'model', detail: 'House 40, Block C' }, km: 2.1, customer: ['Mr Hamid', 'Hamid Sahab', 'حامد صاحب'], rate: 550, price: 1100, fair: 350, budget: 550 },
    { ...base(), id: 'j1', trade: 'paint', at: atHour(addDays(Date.now(), 3), 10), guess: 3, hours: 3, place: { area: 'gulberg', detail: 'House 7, Block L' }, km: 4.2, customer: ['Mrs Khan', 'Khan Sahiba', 'خان صاحبہ'], rate: 400, price: 1200, fair: 350, budget: 420 },
  ],
  nearby: ([[ME, 'paint'], ['yousaf', 'tap'], ['bilal', 'electric']] as [string, Trade][]).map(([workerId, x]) => ({ workerId, rate: quote(x, []).total })),
  talks: [
    { id: 't1', top: true, customer: ['Rubina', 'Rubina', 'روبینہ'], trade: 'paint', status: 'talking', at: atHour(addDays(Date.now(), 1), 15), guess: 2, place: { area: 'dha', detail: '' }, km: 7.5, addons: [], rate: 350, topics: ['time', 'place', 'work', 'trust'], bids: [{ who: 'customer', price: 350 }, { who: 'worker', price: 420 }] },
    { id: 't2', customer: ['Kashif Store', 'Kashif Store', 'کاشف اسٹور'], trade: 'labour', status: 'waiting', at: atHour(addDays(Date.now(), 1), 16), guess: 3, place: { area: 'iqbal', detail: '' }, km: 3.2, addons: ['heavy'], rate: 210, topics: ['time', 'place', 'work'], bids: [{ who: 'customer', price: 210 }, { who: 'worker', price: 250 }] },
  ],
  workerFeed: [
    { id: 'f0', at: Date.now(), kind: 'booked', jobId: 'j0', amount: 1100 },
    { id: 'f1', at: Date.now() - 26 * HOURS, kind: 'paid', amount: 1500 },
    { id: 'f2', at: Date.now() - 27 * HOURS, kind: 'review', amount: 5 },
  ],
  customerFeed: [
    { id: 'g0', at: Date.now() - 74 * HOURS, kind: 'got_rated', jobId: 'p1', workerId: 'yousaf', amount: 5 },
    { id: 'g1', at: Date.now() - 75 * HOURS, kind: 'finished', jobId: 'p1', workerId: 'yousaf', amount: 450 },
  ],
})

const KEY = 'poori-dihari-demo-14'
function load(): State {
  try { const s = sessionStorage.getItem(KEY); if (s) return JSON.parse(s) } catch { /* private mode */ }
  return fresh()
}

let state = load()
const subs = new Set<() => void>()
const timers = new Set<number>()
let n = Date.now() % 1e6

const id = () => 'x' + (++n).toString(36)
function set(fn: (s: State) => Partial<State>) {
  state = { ...state, ...fn(state) }
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...state, jobs: state.jobs.map(j => ({ ...j, photo: undefined })) })) } catch { /* ignore */ }
  subs.forEach(f => f())
}
const later = (ms: number, fn: () => void) => { const t = window.setTimeout(() => { timers.delete(t); fn() }, ms); timers.add(t) }
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
const job = (jid: string) => state.jobs.find(j => j.id === jid)
const patch = (jid: string, p: Partial<Job>) => set(s => ({ jobs: s.jobs.map(j => (j.id === jid ? { ...j, ...p } : j)) }))
const toWorker = (e: Omit<FeedItem, 'id' | 'at'>) => set(s => ({ workerFeed: [{ ...e, id: id(), at: nowOf(s) }, ...s.workerFeed].slice(0, 20) }))
const toCustomer = (e: Omit<FeedItem, 'id' | 'at'>) => set(s => ({ customerFeed: [{ ...e, id: id(), at: nowOf(s) }, ...s.customerFeed].slice(0, 20) }))

/** A cancelled or changed job must not leave old "confirmed" news behind. */
const forget = (jid: string) => set(s => {
  const keep = (e: FeedItem) => e.jobId !== jid || !['booked', 'worker_found', 'best_job'].includes(e.kind)
  return { workerFeed: s.workerFeed.filter(keep), customerFeed: s.customerFeed.filter(keep) }
})

/** Which people are really holding a phone. The others are played by this file. */
let live = { worker: false, customer: false }
const workerIsPlayed = (j: Job) => j.workerId !== ME || !live.worker
const customerIsPlayed = (j: Job) => !j.mine || !live.customer

const HOLDS = ['offer', 'booked', 'working', 'finished', 'paid']
const end = (j: Job) => j.at + (j.hours || j.guess) * 60 * MIN
/** Does this job run into one the worker already has? */
const clash = (at: number, until: number, except?: string) =>
  state.jobs.some(j => j.id !== except && j.workerId === ME && HOLDS.includes(j.phase) && at < end(j) && j.at < until)
const dayOff = (at: number) => !state.me.available && sameDay(at, addDays(nowOf(state), 1))

/** The first of the worker's conditions that this job does not meet. */
const NEAR_KM = 5, SHORT_HOURS = 3, SUNSET = 18, GOOD_STARS = 4
function broken(j: Pick<Job, 'trade' | 'addons' | 'km' | 'guess' | 'at' | 'customer'>, km = j.km): Term | undefined {
  const c = state.customers[j.customer[0]]
  const breaks: Record<Term, boolean> = {
    light: j.addons.includes('heavy') || j.trade === 'labour' || j.trade === 'brick', pay: false, near: km > NEAR_KM, short: j.guess > SHORT_HOURS,
    day: j.at + j.guess * 60 * MIN > atHour(j.at, SUNSET), cash: !!c?.jobs && !c.paysOnTime, stars: (c?.rating ?? 5) < GOOD_STARS, friday: new Date(j.at).getDay() === 5,
  }
  return state.me.terms.find(x => breaks[x])
}
const wants = (x: Term) => state.me.terms.includes(x)

const PER_KM = 30, PER_STAR = 40 // rupees a kilometre or a star is worth when comparing
const busy = (j: Job, w: Worker) => w.id === ME && (!state.me.verified || dayOff(j.at) || clash(j.at, end(j), j.id))
const unfit = (j: Job, w: Worker) => w.id === ME && !!broken(j, w.km)
const asks = (j: Job, w: Worker) => j.fair * (ASKS[w.id] ?? 1)
const score = (j: Job, w: Worker) => w.rating * PER_STAR - w.km * PER_KM - asks(j, w)
const ranked = (j: Job) => WORKERS.filter(w => w.trades.includes(j.trade)).sort((a, b) => score(j, b) - score(j, a))
const pickWorker = (j: Job): string | null => ranked(j).find(w => !j.refused.includes(w.id) && !busy(j, w) && !unfit(j, w))?.id ?? null

/** Every worker the customer's agent weighs up. The others wait their turn, then name their price. */
function scoutsFor(j: Job, done: boolean): Scout[] {
  const best = j.workerId ? workerById(j.workerId) : null
  const rest = ranked(j).filter(w => w.id !== best?.id).sort((a, b) => Number(j.refused.includes(a.id)) - Number(j.refused.includes(b.id)))
  const said = j.bids.slice(0, Math.max(0, j.shown - j.topics.length)).filter(b => b.who === 'worker').pop()?.price
  return [
    ...(best ? [{ workerId: best.id, status: done ? 'best' as const : 'talking' as const, rate: said }] : []),
    ...rest.map((w, i): Scout => {
      if (j.refused.includes(w.id)) return { workerId: w.id, status: 'no', no: 'refused' }
      if (busy(j, w)) return { workerId: w.id, status: 'no', no: 'busy' }
      if (unfit(j, w)) return { workerId: w.id, status: 'no', no: 'terms' }
      const from = 1 + i * 2; const rate = to10(asks(j, w) * 1.2)
      if (done) return { workerId: w.id, status: 'no', rate }
      return j.shown > from ? { workerId: w.id, status: 'talking', rate } : { workerId: w.id, status: j.shown === from ? 'talking' : 'waiting' }
    }),
  ]
}
const scout = (jid: string, done = false) => { const j = job(jid); if (j?.mine) patch(jid, { scouts: scoutsFor(j, done) }) }

/** `firm`: the worker's condition is higher pay, so the agent asks for more and gives way less. */
function makeBids(fair: number, budget: number, firm: boolean): Bid[] {
  const ask = to10(fair * (firm ? 1.35 : 1.2))
  const deal = Math.max(fair, Math.min(budget, to10(firm ? fair * 1.2 : (fair + Math.min(budget, ask)) / 2)))
  if (deal === fair) return [{ who: 'customer', price: fair }, { who: 'worker', price: fair }]
  return [{ who: 'customer', price: fair }, { who: 'worker', price: ask }, { who: 'customer', price: deal }, { who: 'worker', price: deal }]
}

/** Trust is settled only when other workers have really vouched for this customer. */
const topicsFor = (j: Job, w: string): Topic[] => { const c = state.customers[j.customer[0]]; return ['time', 'place', 'work', ...(w === ME && state.me.terms.length ? ['terms' as const] : []), ...(c?.paysOnTime && c.jobs && c.rating ? ['trust' as const] : [])] }

/** Weighs the job against every other customer the agent is talking to: money, distance, free time and stars. */
function choose(j: Job): Choice {
  const starsOf = (name: string) => state.customers[name]?.rating ?? 4
  const others = state.talks.slice(0, 2).filter(x => x.id !== j.id && x.status !== 'agreed') // the two on the home screen
  const no = others.flatMap(x => {
    if (broken(x)) return [{ x, no: 'terms' as WhyNot }]
    if (clash(x.at, x.at + x.guess * 60 * MIN, x.id)) return [{ x, no: 'busy' as WhyNot }]
    const loss: [WhyNot, number][] = [['pay', j.rate - x.rate], ['far', (x.km - j.km) * PER_KM], ['stars', (starsOf(j.customer[0]) - starsOf(x.customer[0])) * PER_STAR]]
    const worst = loss.sort((a, b) => b[1] - a[1])[0]
    return worst[1] > 0 ? [{ x, no: worst[0] }] : []
  })
  const yes: WhyYes[] = []
  if (others.every(x => x.rate < j.rate)) yes.push('pay')
  if (others.every(x => x.km > j.km)) yes.push('near')
  yes.push('free')
  if (state.customers[j.customer[0]]?.paysOnTime) yes.push('trust')
  return { yes, terms: state.me.terms, others: no.map(({ x, no }) => ({ id: x.id, customer: x.customer, trade: x.trade, rate: x.rate, km: x.km, no })) }
}

/** Marks one top pick: the customer who agreed, or the best of the others until a new one has named a price. */
function withTop(list: Talk[], fresh = ''): Talk[] {
  const worth = (x: Talk) => x.rate * (wants('pay') ? 2 : 1) - x.km * PER_KM * (wants('near') ? 2 : 1) + (state.customers[x.customer[0]]?.rating ?? 4) * PER_STAR * (wants('stars') ? 2 : 1)
  const why = (x: Talk) => (x.status === 'agreed' || state.jobs.some(j => j.id === x.id) ? undefined : broken(x))
  const best = list.find(x => x.status === 'agreed') ?? list.filter(x => x.id !== fresh && !why(x) && !x.stuck && x.status !== 'low').sort((a, b) => worth(b) - worth(a))[0]
  return list.map(x => ({ ...x, top: x === best, breaks: why(x) }))
}

function setTalk(j: Job, status: 'talking' | 'agreed' | null) {
  set(s => {
    const rest = s.talks.filter(t => t.id !== j.id)
    if (!status) return { talks: withTop(rest) }
    return { talks: withTop([{ id: j.id, customer: j.customer, trade: j.trade, status, at: j.at, guess: j.guess, place: j.place, km: j.km, addons: j.addons, rate: j.rate, topics: j.topics, bids: j.bids }, ...rest].slice(0, 4), status === 'talking' ? j.id : '') }
  })
}

const BEAT = 1700 // between two bids, long enough to see the agents act
const TOPIC = 2200 // a question and its answer, long enough to read both
const HANDSHAKE = 2400
function talk(jid: string) {
  const j = job(jid)
  if (!j || j.phase !== 'talking') return
  if (j.shown < j.topics.length + j.bids.length) {
    later(j.shown > 0 && j.shown <= j.topics.length ? TOPIC : BEAT, () => { const k = job(jid); if (k?.phase === 'talking') { patch(jid, { shown: k.shown + 1 }); scout(jid); talk(jid) } })
    return
  }
  if (!j.shaken) return later(HANDSHAKE, () => { if (job(jid)?.phase === 'talking') { patch(jid, { shaken: true }); talk(jid) } })
  const rate = j.bids[j.bids.length - 1].price
  patch(jid, { phase: 'offer', rate, why: j.workerId === ME ? choose({ ...j, rate }) : undefined, workerYes: false, customerYes: false })
  scout(jid, true)
  if (j.workerId === ME) { setTalk({ ...j, rate }, 'agreed'); toWorker({ kind: 'best_job', jobId: jid, amount: job(jid)!.rate }) }
  playOffer(jid)
}

/** While both are deciding, plays whichever side has no phone. */
function playOffer(jid: string) {
  const j = job(jid)
  if (j?.phase !== 'offer') return
  if (!j.workerYes) { if (workerIsPlayed(j)) later(2600, () => { const k = job(jid); if (k?.phase === 'offer' && !k.workerYes && k.workerId === j.workerId) backend.workerAnswer(jid, true, k.guess) }) }
  else if (customerIsPlayed(j)) later(2200, () => backend.customerAnswer(jid, true))
}

function start(jid: string) {
  const j = job(jid)
  if (!j) return
  const w = pickWorker(j)
  if (!w) { patch(jid, { phase: 'none', workerId: '' }); scout(jid, true); if (j.mine) toCustomer({ kind: 'none_found', jobId: jid }); return }
  patch(jid, { phase: 'talking', workerId: w, km: workerById(w).km, topics: topicsFor(j, w), bids: makeBids(j.fair, j.budget, w === ME && wants('pay')), shown: 0, shaken: false, hours: 0, price: 0, workerYes: false, customerYes: false })
  scout(jid)
  if (w === ME) setTalk(job(jid)!, 'talking')
  talk(jid)
}

function maybeBook(jid: string) {
  const j = job(jid)
  if (!j || j.phase !== 'offer' || !j.workerYes || !j.customerYes) return
  patch(jid, { phase: 'booked' })
  if (j.workerId === ME) { setTalk(j, null); toWorker({ kind: 'booked', jobId: jid, amount: j.price }) }
  if (j.mine) toCustomer({ kind: 'booked', jobId: jid, workerId: j.workerId, amount: j.price })
  playDay(jid)
}

/** Once it is time for the job, plays whichever side has no phone. */
function playDay(jid: string) {
  const j = job(jid)
  if (!j || !j.mine || nowOf(state) < j.at - 15 * MIN) return
  if (workerIsPlayed(j)) {
    if (j.phase === 'booked') later(2500, () => { if (job(jid)?.phase === 'booked') backend.workerArrived(jid) })
    if (j.phase === 'working') later(4000, () => { if (job(jid)?.phase === 'working') backend.workerFinished(jid) })
  }
}

function newJob(p: Partial<Job> & Pick<Job, 'trade' | 'guess' | 'addons' | 'at' | 'budget'>): Job {
  const fair = quote(p.trade, p.addons).total
  return { ...base(), id: id(), place: state.home, km: 1.2, customer: ['Sana', 'Sana', 'ثنا'], fair, rate: fair, hours: 0, price: 0, workerId: '', phase: 'talking', workerYes: false, customerYes: false, ...p }
}

export const backend: Backend & {
  demo: {
    live(p: Partial<typeof live>): void; reset(): void; jump(jobId?: string): void; setOnline(v: boolean): void
    lowOffer(): void; anotherCustomer(): void
  }
} = {
  get: () => state,
  subscribe: f => { subs.add(f); return () => subs.delete(f) },

  async askAgent(who, words) { await wait(900); return understand(who, words) },

  async readPhoto({ sample }) {
    await wait(2200)
    if (!sample) return { trade: null, guess: 2, addons: [], safety: [] } // the mock cannot see: the real model goes here
    return { trade: sample, ...READINGS[sample] }
  },
  quote,
  reportLowOffer(amount, fair) {
    toCustomer({ kind: 'price_stopped', amount, fair })
    if (!state.workerFeed.some(e => e.kind === 'low_blocked' && e.amount === amount)) toWorker({ kind: 'low_blocked', amount, fair })
  },
  async sendAgent(r) {
    await wait(900)
    const reasons = guardian(r.note)
    if (reasons.length) { toCustomer({ kind: 'post_stopped' }); toWorker({ kind: 'unsafe_blocked' }); return { ok: false, by: 'guardian', reasons } }
    const fair = quote(r.trade, r.addons).total
    if (r.budget < fair) { this.reportLowOffer(r.budget, fair); return { ok: false, by: 'referee', fair } }
    const { note: _note, ...rest } = r
    const j = newJob({ ...rest, mine: true })
    set(s => ({ home: r.place, jobs: [...s.jobs, j] }))
    start(j.id)
    return { ok: true, jobId: j.id }
  },
  customerAnswer(jid, yes, pay) {
    const j = job(jid)
    if (!j || j.phase !== 'offer' || !j.workerYes) return
    if (!yes) {
      forget(jid)
      if (j.workerId === ME) { setTalk(j, null); toWorker({ kind: 'other_chosen', jobId: jid }) }
      patch(jid, { refused: [...j.refused, j.workerId] })
      return start(jid)
    }
    patch(jid, { customerYes: true, ...(pay ? { pay } : {}) })
    maybeBook(jid)
  },
  customerCancel(jid) {
    const j = job(jid)
    if (!j) return
    const wasBooked = j.phase === 'booked' || j.phase === 'offer'
    patch(jid, { phase: 'cancelled' })
    forget(jid)
    setTalk(j, null)
    if (j.workerId === ME && wasBooked) { toWorker({ kind: 'cancelled', jobId: jid }); later(6000, () => backend.demo.anotherCustomer()) }
  },
  async customerPay(jid, pay) {
    if (pay) patch(jid, { pay })
    const j = job(jid)
    if (!j) return
    if (j.pay !== 'cash') {
      await wait(1800)
      patch(jid, { customerPaid: true, moneyMissing: false, phase: 'paid' })
      if (j.workerId === ME) { set(s => ({ me: { ...s.me, jobsDone: s.me.jobsDone + 1 } })); toWorker({ kind: 'paid', jobId: jid, amount: j.price }) }
      if (j.mine && workerIsPlayed(j)) later(3500, () => backend.rateCustomer(jid, 5))
      return
    }
    patch(jid, { customerPaid: true, moneyMissing: false })
    if (j.mine && workerIsPlayed(j)) later(2000, () => backend.workerGotCash(jid, true))
  },
  review(jid, stars) {
    patch(jid, { stars })
    if (job(jid)?.workerId === ME) toWorker({ kind: 'review', jobId: jid, amount: stars })
  },
  repeat(jid, every) { patch(jid, { repeat: every }) },

  setAvailable(yes) { set(s => ({ me: { ...s.me, available: yes } })) },
  async hearTerms(words) { await wait(700); return termsIn(words) },
  setTerms(terms, ownTerms) { set(s => ({ me: { ...s.me, terms, ownTerms } })); set(s => ({ talks: withTop(s.talks) })) },
  setUpWorker(trade, target) {
    set(s => ({ me: { ...s.me, trade, target, verified: false, isNew: true, jobsDone: 0, terms: [], ownTerms: [] }, jobs: s.jobs.filter(j => j.workerId !== ME), talks: [], workerFeed: [] }))
  },
  workerAnswer(jid, yes, hours) {
    const j = job(jid)
    if (!j || j.phase !== 'offer') return
    if (!yes) {
      forget(jid)
      setTalk(j, null)
      patch(jid, { refused: [...j.refused, ME] })
      if (j.mine) { toCustomer({ kind: 'worker_no', jobId: jid, workerId: ME }); start(jid) } else patch(jid, { phase: 'cancelled' })
      return
    }
    const h = hours ?? j.guess
    patch(jid, { workerYes: true, hours: h, price: h * j.rate })
    if (j.mine) toCustomer({ kind: 'worker_found', jobId: jid, workerId: j.workerId, amount: h * j.rate })
    playOffer(jid)
  },
  workerCancel(jid) {
    const j = job(jid)
    if (!j) return
    forget(jid)
    if (!j.mine) return patch(jid, { phase: 'cancelled' })
    patch(jid, { refused: [...j.refused, ME] })
    toCustomer({ kind: 'worker_cancelled', jobId: jid, workerId: ME })
    start(jid)
  },
  workerArrived(jid) {
    const j = job(jid)
    if (j?.phase !== 'booked') return
    patch(jid, { phase: 'working' })
    if (j.mine) toCustomer({ kind: 'arrived', jobId: jid, workerId: j.workerId })
    playDay(jid)
  },
  workerFinished(jid) {
    const j = job(jid)
    if (j?.phase !== 'working') return
    patch(jid, { phase: 'finished' })
    if (j.mine) toCustomer({ kind: 'finished', jobId: jid, workerId: j.workerId, amount: j.price })
    if (customerIsPlayed(j)) later(2200, () => backend.customerPay(jid))
  },
  rateCustomer(jid, stars) {
    const j = job(jid)
    if (!j || j.customerStars) return
    patch(jid, { customerStars: stars })
    set(s => {
      const c = s.customers[j.customer[0]] ?? { rating: null, ratings: 0, jobs: 0, paysOnTime: true, look: 4 }
      const rating = Math.round((((c.rating ?? 0) * c.ratings + stars) / (c.ratings + 1)) * 10) / 10
      return { customers: { ...s.customers, [j.customer[0]]: { ...c, rating, ratings: c.ratings + 1, jobs: c.jobs + 1, paysOnTime: true } } }
    })
    if (j.mine) toCustomer({ kind: 'got_rated', jobId: jid, workerId: j.workerId, amount: stars })
  },
  workerGotCash(jid, yes) {
    const j = job(jid)
    if (!j || j.phase !== 'finished') return
    if (!yes) return patch(jid, { moneyMissing: true, customerPaid: false })
    patch(jid, { phase: 'paid', moneyMissing: false })
    if (j.workerId === ME) { set(s => ({ me: { ...s.me, jobsDone: s.me.jobsDone + 1 } })); toWorker({ kind: 'paid', jobId: jid, amount: j.price }) }
    if (j.mine && workerIsPlayed(j)) later(3500, () => backend.rateCustomer(jid, 5))
    if (customerIsPlayed(j)) later(2500, () => backend.review(jid, 5))
  },

  demo: {
    live(p) { live = { ...live, ...p } },
    reset() { timers.forEach(clearTimeout); timers.clear(); set(fresh) },
    /** Moves the clock to just before a booked job. */
    jump(jobId) {
      const now = nowOf(state)
      const next = state.jobs.filter(j => j.phase === 'booked' && j.at > now && (!jobId || j.id === jobId)).sort((a, b) => Number(b.mine) - Number(a.mine) || a.at - b.at)[0]
      if (!next) return
      const skip = state.skip + next.at - 10 * MIN - now
      set(s => ({ skip, jobs: s.jobs.map(j => (j.phase === 'booked' && !j.mine && end(j) < next.at ? { ...j, phase: 'paid', customerPaid: true, stars: 5 } : j)) }))
      state.jobs.forEach(j => playDay(j.id))
    },
    setOnline(v) { set(() => ({ online: v })) },
    lowOffer() { toWorker({ kind: 'low_blocked', amount: 200, fair: 355 }) },
    anotherCustomer() {
      if (!state.me.verified || !state.me.available || state.skip) return
      const day = addDays(dayStart(nowOf(state)), 1)
      const at = [14, 17, 11].map(h => atHour(day, h)).find(x => !clash(x, x + 120 * MIN) && !state.jobs.some(j => j.phase === 'talking' && j.workerId === ME && j.at === x))
      if (!at) return
      const j = newJob({ trade: 'paint', guess: 2, addons: ['ladder'], at, budget: 400, customer: ['Hina', 'Hina', 'حنا'], place: { area: 'iqbal', detail: 'House 7, Neelam Block' } })
      set(s => ({ jobs: [...s.jobs, j] }))
      start(j.id)
    },
  },
}

// Pick up where a page reload left off.
state.jobs.forEach(j => {
  if (j.phase === 'talking') talk(j.id)
  playOffer(j.id)
})
