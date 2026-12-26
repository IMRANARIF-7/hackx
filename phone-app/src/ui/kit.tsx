import { ArrowLeft, Bell, Calendar, Microphone, CaretRight, Check, Minus, Phone as PhoneIcon, Plus, SpeakerHigh, Star, Stop, WifiSlash, X, House, Briefcase, IdentificationCard, User } from './icons'
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { workerById } from '../backend/mock'
import type { FeedItem, Job, State, Trade } from '../backend/types'
import { twinned, type Key, type T } from '../i18n'
import { BUSY, clock, dayIn, dayName, nowOf, partOf, sameDay, wallClock, whenName } from '../when'
import { useBackend, usePhone, usePhoneState, useT } from '../phone'
import { AgentFace, Face, NewsArt, Scene, SlotPic, TradePic } from './art'
import { areaName } from './AreaMap'
import { hush, pageLines, speak, useSpeaking } from './speech'

/** Says a few given lines aloud. Tap again to stop. */
export function useSay(lines: string[]): [boolean, () => void] {
  const t = useT(); const p = usePhone(); const [key] = useState(() => Symbol()); const on = useSpeaking(key)
  useEffect(() => () => hush(key), [t.lang])
  return [on, () => { if (on) hush(key); else if (!speak(lines.map(text => ({ text })), t.lang, key)) p.toast(t('no_voice')) }]
}
/** A small speaker for one box on the page. */
export function Say({ lines }: { lines: string[] }) {
  const t = useT(); const [on, tap] = useSay(lines)
  return <button type="button" className={`say ${on ? 'on' : ''}`} onClick={tap} aria-label={`${t(on ? 'stop' : 'listen')}: ${lines[0]}`}>{on ? <Stop weight="fill" /> : <SpeakerHigh weight="fill" />}</button>
}

/** Reads the whole page aloud. Tap to start, tap again to stop. */
export function Listen({ big }: { big?: boolean }) {
  const t = useT(); const p = usePhone(); const [key] = useState(() => Symbol()); const on = useSpeaking(key)
  useEffect(() => () => hush(key), [t.lang]) // leaving the page, or changing the language, stops it
  const tap = (e: MouseEvent<HTMLElement>) => {
    if (on) return hush()
    if (!speak(pageLines(e.currentTarget.closest<HTMLElement>('.screen')!, t('chosen')), t.lang, key)) p.toast(t('no_voice'))
  }
  return (
    <button type="button" className={`listen ${on ? 'on' : ''} ${big ? 'big' : ''}`} onClick={tap} aria-label={on ? t('stop') : t('listen')}>
      {on ? <Stop weight="fill" /> : <SpeakerHigh weight="fill" />}{big && <span>{on ? t('stop') : t('listen')}</span>}
    </button>
  )
}

/** The solid top of a home screen, behind the clock. The white page slides up inside it, so its colour always matches the page and never jumps. */
function Cap() {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const cap = ref.current!; const scroll = cap.parentElement!
    const move = () => {
      const body = scroll.querySelector<HTMLElement>('.body')
      if (body) (cap.firstElementChild as HTMLElement).style.transform = `translateY(${Math.max(-24, body.offsetTop - scroll.scrollTop)}px)`
    }
    move(); scroll.addEventListener('scroll', move, { passive: true })
    return () => scroll.removeEventListener('scroll', move)
  }, [])
  return <div ref={ref} className="cap" aria-hidden="true"><i /></div>
}

export function Screen({ title, children, foot, onBack, tone = 'plain', tabs, reader = true, className = '' }: {
  title?: string; children: ReactNode; foot?: ReactNode; onBack?: () => void; tone?: 'plain' | 'yellow' | 'brick'; tabs?: boolean; reader?: boolean; className?: string
}) {
  const p = usePhone(); const t = useT(); const home = title === undefined && tabs
  return (
    <div className={`screen ${tone} ${className}`}>
      {title !== undefined && (
        <header className={`bar ${tabs ? 'top' : ''}`}>
          <div className="barrow">
            {tabs ? <h1>{title}</h1> : <button type="button" className="round" aria-label={t('back')} onClick={onBack ?? (() => p.back())}><ArrowLeft className="flip" /></button>}
            {reader && <Listen />}
          </div>
          {!tabs && title && <h1>{title}</h1>}
        </header>
      )}
      <div className="scroll">{home && <Cap />}{children}</div>
      {foot && <footer className="foot">{foot}</footer>}
      {tabs && <Tabs />}
    </div>
  )
}

function Tabs() {
  const p = usePhone(); const s = useBackend(); const t = useT(); const { stack } = usePhoneState()
  const cur = stack[stack.length - 1].name
  const list = p.role === 'worker'
    ? [['home', 'home', House], ['work', 'work', Briefcase], ['card', 'my_card', IdentificationCard], ['news', 'news', Bell]] as const
    : [['home', 'home', House], ['jobs', 'work', Briefcase], ['me', 'me', User]] as const
  return (
    <nav className={p.role === 'worker' ? 'tabs mid' : 'tabs'}>
      {list.map(([n, k, I], i) => (
        <Fragment key={n}>
          {p.role === 'worker' && i === 2 && <button type="button" className="navmic" onClick={() => { const o = myOffer(s); if (o) p.go('offer', o.id); else p.go('agent', 'mic') }}><i><Microphone weight="fill" /></i><span>{t('speak')}</span></button>}
          <button type="button" aria-current={cur === n ? 'page' : undefined} onClick={() => p.tab(n)}><I weight={cur === n ? 'fill' : 'bold'} /><span>{t(k)}</span></button>
        </Fragment>
      ))}
    </nav>
  )
}

export function Btn({ children, onClick, kind = 'main', icon, disabled, busy, className = '' }: {
  children: ReactNode; onClick?: () => void; kind?: 'main' | 'soft' | 'yes' | 'quiet' | 'yellow'; icon?: ReactNode; disabled?: boolean; busy?: boolean; className?: string
}) {
  return <button type="button" className={`btn ${kind} ${className}`} onClick={onClick} disabled={disabled || busy} aria-busy={busy}>{busy ? <i className="dots"><b /><b /><b /></i> : icon}<span>{children}</span></button>
}

/** The big tick and cross. Same place, same colours, everywhere. */
export function YesNo({ yes, no, big, onYes, onNo }: { yes: string; no: string; big?: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div className={`yesno ${big ? 'big' : ''}`}>
      <button type="button" className="no" onClick={onNo}><X weight="bold" /><span>{no}</span></button>
      <button type="button" className="yes" onClick={onYes}><Check weight="bold" /><span>{yes}</span></button>
    </div>
  )
}

export function Stepper({ value, onChange, min, max, step, show, label }: { value: number; onChange: (n: number) => void; min: number; max: number; step: number; show: string; label: string }) {
  const t = useT()
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={t('less')} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}><Minus weight="bold" /></button>
      <output aria-live="polite">{show}</output>
      <button type="button" aria-label={t('more')} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}><Plus weight="bold" /></button>
    </div>
  )
}

export function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const t = useT(); const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [])
  return (
    <div className="veil"><button type="button" className="veil-hit" aria-label={t('close')} onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" tabIndex={-1} ref={ref}>{children}</div></div>
  )
}

export function CancelSheet({ onYes, onClose }: { onYes: () => void; onClose: () => void }) {
  const t = useT()
  return <Sheet onClose={onClose}><h2>{t('sure_cancel')}</h2><Btn onClick={onClose} kind="soft">{t('no_keep')}</Btn><Btn onClick={onYes}>{t('yes_cancel')}</Btn></Sheet>
}

export const tradeKey = (x: Trade) => `t_${x}` as Key
export const whoKey = (x: Trade) => `w_${x}` as Key
export const wname = (t: T, id: string) => t.pick(workerById(id).name)

/** The worker's confirmed jobs, soonest first. Give a day to see only that day. */
export const myJobs = (s: State, day?: number) => s.jobs.filter(j => j.workerId === 'akram' && BUSY.includes(j.phase) && (day === undefined || sameDay(j.at, day))).sort((a, b) => a.at - b.at)
export const myOffer = (s: State) => s.jobs.find(j => j.workerId === 'akram' && j.phase === 'offer' && !j.workerYes)
export const earned = (s: State, day: number) => myJobs(s, day).reduce((n, j) => n + j.price, 0)
/** The worker has said how long it takes; the customer has not answered yet. */
export const toAnswer = (j: Job) => j.phase === 'offer' && j.workerYes && !j.customerYes
export const priceOf = (t: T, j: Job) => (j.price ? t.rs(j.price) : t.rate(j.rate))

export function WhenBit({ at }: { at: number }) {
  const t = useT(); const s = useBackend()
  return <span className="whenbit"><SlotPic slot={partOf(at)} size={36} /><b>{dayName(t, at, nowOf(s))}</b><small>{clock(t, at)}</small></span>
}

/** The day ring. One green arc for each confirmed job; the gap is what is still missing. */
export function Ring({ parts, target, size = 148, from, children }: { parts: number[]; target: number; size?: number; from?: number; children: ReactNode }) {
  const R = 42; const L = 2 * Math.PI * R
  const total = parts.reduce((a, b) => a + b, 0)
  const full = total >= target
  const scale = full ? L / total : L / target
  const gap = parts.length > 1 || !full ? 3.5 : 0
  const [grown, grow] = useState(from === undefined)
  useEffect(() => { const x = setTimeout(() => grow(true), 350); return () => clearTimeout(x) }, [])
  let at = 0
  return (
    <div className={`ring ${full && grown ? 'full' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="track" cx="50" cy="50" r={R} />
        {parts.map((p, i) => {
          const len = Math.max(0, p * scale - gap); const start = at + gap / 2; at += p * scale
          const show = grown || i < parts.length - 1 ? len : 0
          return <circle key={i} className="arc" cx="50" cy="50" r={R} strokeDasharray={`${show} ${L}`} strokeDashoffset={-start} style={{ opacity: show ? 1 : 0 }} />
        })}
      </svg>
      <div className="ring-in">{children}</div>
    </div>
  )
}

export function Stars({ n, onPick }: { n: number; onPick?: (n: number) => void }) {
  const t = useT()
  return <div className={`stars ${onPick ? 'pick' : ''}`} role={onPick ? undefined : 'img'} aria-label={onPick ? undefined : t('star_n', { n })}>{[1, 2, 3, 4, 5].map(i => onPick
    ? <button type="button" key={i} aria-label={t('star_n', { n: i })} onClick={() => onPick(i)} className={i <= n ? 'on' : ''}><Star weight="fill" /></button>
    : <Star key={i} weight="fill" className={i <= n ? 'on' : ''} />)}</div>
}

export function Call({ to, label }: { to: string; label: string }) {
  return <a className="btn soft" href={`tel:${to}`}><PhoneIcon weight="fill" /><span>{label}</span></a>
}

// ---- news ----
interface NewsView { title: string; sub?: string; desc: string; tone: 'good' | 'stop' | 'note'; pic: ReactNode; art: ReactNode }
export function newsView(e: FeedItem, t: T, s: State): NewsView {
  const j = s.jobs.find(x => x.id === e.jobId)
  const w = e.workerId ? wname(t, e.workerId) : ''; const look = e.workerId ? workerById(e.workerId).look : 0
  const rs = t.rs(e.amount ?? 0); const low = t('low_blocked_sub', { a: rs, f: t.rate(e.fair ?? 0) })
  const face = <Face look={look} size={40} />
  const pic = j ? <TradePic trade={j.trade} size={36} /> : <AgentFace side="worker" size={36} />
  const mine = <AgentFace side="customer" size={36} />
  const job = j ? <Scene trade={j.trade} photo={j.photo} /> : <NewsArt kind="money" />
  const person = <NewsArt kind="person" look={look} />
  switch (e.kind) {
    case 'low_blocked': return { title: t('low_blocked'), sub: low, desc: low, tone: 'stop', pic, art: <NewsArt kind="low" /> }
    case 'unsafe_blocked': return { title: t('unsafe_blocked'), sub: t('d_unsafe'), desc: t('d_unsafe'), tone: 'stop', pic, art: <NewsArt kind="night" /> }
    case 'best_job': return { title: t('best_job'), sub: t('want_it'), desc: t('want_it'), tone: 'good', pic, art: job }
    case 'other_chosen': return { title: t('w_other'), sub: t('offer_gone_sub'), desc: t('offer_gone_sub'), tone: 'note', pic, art: job }
    case 'cancelled': return { title: t('w_cancelled'), sub: t('w_cancelled_sub'), desc: t('w_cancelled_sub'), tone: 'note', pic, art: job }
    case 'paid': return { title: t('w_paid', { rs }), desc: t('d_paid'), tone: 'good', pic, art: <NewsArt kind="money" /> }
    case 'review': return { title: t('w_review', { n: e.amount ?? 5 }), desc: t('d_review'), tone: 'good', pic, art: <NewsArt kind="stars" /> }
    case 'booked': return e.workerId ? { title: t('c_booked', { w, d: dayIn(t, j?.at ?? e.at, nowOf(s)) }), sub: rs, desc: t('d_booked_c'), tone: 'good', pic: face, art: person } : { title: t('w_booked', { rs }), sub: j && t.pick(j.customer), desc: t('d_booked_w'), tone: 'good', pic, art: job }
    case 'worker_found': return { title: t('worker_found'), sub: t('c_offer', { w, rs }), desc: `${t('c_offer', { w, rs })}. ${t('d_found')}`, tone: 'good', pic: face, art: person }
    case 'worker_no': return { title: t('n_worker_no', { w }), desc: t('d_change'), tone: 'note', pic: face, art: person }
    case 'worker_cancelled': return { title: t('n_worker_cancelled', { w }), desc: t('d_change'), tone: 'note', pic: face, art: person }
    case 'none_found': return { title: t('c_none'), sub: t('c_none_sub'), desc: t('c_none_sub'), tone: 'note', pic: mine, art: job }
    case 'arrived': return { title: t('n_arrived', { w }), desc: t('d_arrived'), tone: 'good', pic: face, art: person }
    case 'finished': return j?.phase === 'paid' ? { title: t('ph_finished'), desc: `${w}, ${rs}`, tone: 'good', pic: face, art: job } : { title: t('c_finished', { rs }), desc: t('d_finished'), tone: 'good', pic: face, art: job }
    case 'got_rated': return { title: t('n_got_rated', { w, n: e.amount ?? 5 }), desc: t('d_rated'), tone: 'good', pic: face, art: <NewsArt kind="stars" /> }
    case 'post_stopped': return { title: t('n_post_stopped'), sub: t('stopped_sub'), desc: t('stopped_sub'), tone: 'stop', pic: mine, art: <NewsArt kind="night" /> }
    case 'price_stopped': return { title: t('n_price_stopped'), sub: low, desc: low, tone: 'stop', pic: mine, art: <NewsArt kind="low" /> }
  }
}

/** Stars for a customer, shown to workers. */
export function CustomerStars({ name }: { name: string }) {
  const t = useT(); const c = useBackend().customers[name]
  return c?.rating ? <span className="cstars" role="img" aria-label={`${c.rating.toFixed(1)} ${t('stars')}`}><Star />{c.rating.toFixed(1)}</span> : <span className="cstars new">{t('new_customer')}</span>
}

const whenOf = twinned((t, at: number, now: number) => {
  const d = new Date(at)
  if (sameDay(at, now)) return t('today')
  return d.toLocaleDateString(t.lang === 'ur' ? 'ur-PK-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
})

/** News, laid out like a magazine: the newest story large, the rest as rows. */
export function News({ items, all, even }: { items: FeedItem[]; all?: () => void; even?: boolean }) {
  const t = useT(); const s = useBackend(); const p = usePhone()
  return (
    <section className="newsbox">
      {all && <div className="headrow"><h2>{t('news')}</h2>{items.length > 0 && <button type="button" onClick={all}>{t('see_all')}<CaretRight className="flip" /></button>}</div>}
      {!items.length ? <p className="empty">{t('no_news')}</p> : <ul className="news">{(all ? items.slice(0, 3) : items).map((e, i) => {
        const v = newsView(e, t, s)
        return <li key={e.id} className={i || even ? '' : 'lead'}><button type="button" onClick={() => p.open(e)}>{v.art}<span className="story"><strong>{v.title}</strong><span className="desc">{v.desc}</span><span className="date"><Calendar />{whenOf(t, e.at, nowOf(s))}</span></span></button></li>
      })}</ul>}
    </section>
  )
}

/** The only news on the worker's home screen: the next confirmed job. Everything else is on the news page. */
export function NextJob() {
  const t = useT(); const s = useBackend(); const p = usePhone()
  const next = s.jobs.filter(j => j.workerId === 'akram' && ['booked', 'working'].includes(j.phase)).sort((a, b) => a.at - b.at)[0]
  if (!next) return null
  const when = whenName(t, next.at, nowOf(s)); const who = t.pick(next.customer); const area = areaName(t, next.place)
  return (
    <section className="newsbox">
      <button type="button" className="nextjob" onClick={() => p.tab('work')}>
        <span className="nj-text"><span className="nj-go"><Briefcase weight="bold" />{t('work')}<CaretRight className="flip" /></span><em><Check weight="bold" />{t('next_job')}</em><strong>{when}</strong><b>{t.rs(next.price)}</b><small>{who} · {area}</small></span>
        <TradePic trade={next.trade} size={48} />
      </button>
      <Say lines={[t('next_job'), when, t.rs(next.price), who, area]} />
    </section>
  )
}

/** Slides in when something happens while the person is on another screen; also fills the lock screen. */
export function Alerts() {
  const p = usePhone(); const t = useT(); const s = useBackend(); const st = usePhoneState()
  const feed = p.role === 'worker' ? s.workerFeed : s.customerFeed
  const last = useRef(feed[0]?.id)
  const [show, set] = useState<FeedItem | null>(null)
  useEffect(() => {
    const e = feed[0]
    if (!e || e.id === last.current) { last.current = e?.id; return }
    last.current = e.id
    if (p.role === 'worker' && e.kind === 'best_job') speak([{ text: t('best_job') }, { text: t('want_it') }], t.lang, Symbol()) // said aloud, even on a locked phone
    const here = st.stack[st.stack.length - 1]
    if (st.locked || (e.jobId && here.id === e.jobId) || (here.name === 'home' && (p.role === 'customer' || ['best_job', 'booked'].includes(e.kind))) || ['price_stopped', 'post_stopped'].includes(e.kind)) return
    set(e)
  }, [feed[0]?.id])
  useEffect(() => { if (!show) return; const x = setTimeout(() => set(null), 5500); return () => clearTimeout(x) }, [show])

  if (st.locked) {
    const cut = feed.findIndex(e => e.id === st.lockedAt)
    const fresh = (cut < 0 ? feed : feed.slice(0, cut)).slice(0, 3)
    return (
      <div className={`lock ${p.role}`}>
        <div className="locktime"><b>{wallClock(nowOf(s))}</b><span>{t(partOf(nowOf(s)))}</span></div>
        <div className="locknews" aria-live="polite">{fresh.map(e => {
          const v = newsView(e, t, s)
          return <button type="button" key={e.id} onClick={() => { p.set({ locked: false, stack: [{ name: 'home' }] }); p.open(e) }}>{v.pic}<span><strong>{v.title}</strong>{v.sub && <small>{v.sub}</small>}</span></button>
        })}</div>
        <button type="button" className="unlock" onClick={() => p.set({ locked: false })}><AgentFace side={p.role} size={52} /><span>{t('agent_working')}</span><small>{t('swipe_open')}</small></button>
      </div>
    )
  }
  const v = show && newsView(show, t, s)
  return (
    <>
      {v && <button type="button" className={`banner ${v.tone}`} role="status" onClick={() => { set(null); p.open(show!) }}>{v.pic}<span><strong>{v.title}</strong>{v.sub && <small>{v.sub}</small>}</span></button>}
      {st.toast && <div className="toast" role="status">{st.toast}</div>}
    </>
  )
}

export function OfflineBar() {
  const s = useBackend(); const t = useT()
  if (s.online) return null
  return <div className="offline" role="status"><WifiSlash weight="bold" />{t('offline')}</div>
}

export function statusLine(j: Job, t: T, now: number) {
  const w = j.workerId ? wname(t, j.workerId) : ''; const rs = t.rs(j.price)
  switch (j.phase) {
    case 'talking': return t('c_talking')
    case 'offer': return j.workerYes ? t('c_offer', { w, rs }) : t('c_wait_hours', { w })
    case 'booked': return t('c_booked', { w, d: dayIn(t, j.at, now) })
    case 'working': return t('c_working', { w })
    case 'finished': return j.customerPaid ? t('wait_confirm', { w }) : t('c_finished', { rs })
    case 'paid': return t('c_paid')
    case 'none': return t('c_none')
    case 'cancelled': return t('c_cancelled')
  }
}

/** What the other side said. Used on both cards so they always look the same. */
export interface Said { id: string; name: string; look: number; stars: number; text?: string }
export function Reviews({ title, items }: { title: string; items: Said[] }) {
  const t = useT()
  return (
    <section><h2>{title}</h2>
      {!items.length ? <p className="empty">{t('no_reviews')}</p> : <ul className="praise">{items.map(x => <li key={x.id}><Face look={x.look} size={40} /><div><strong>{x.name}</strong>{x.text && <p>{x.text}</p>}</div><Stars n={x.stars} /></li>)}</ul>}
    </section>
  )
}
