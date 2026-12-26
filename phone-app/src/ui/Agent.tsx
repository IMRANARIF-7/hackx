// The AI, made visible: the panel on both home screens, talking to your own agent, and the two agents bargaining.
import { Check, Clock, Star, Microphone, PaperPlane, Sparkle, CaretRight } from './icons'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { backend, workerById } from '../backend/mock'
import type { AgentReply, Choice, Job, State, Talk } from '../backend/types'
import type { Key, T } from '../i18n'
import { emptyDraft, useBackend, usePhone, usePhoneState, useT, type Role } from '../phone'
import { AgentFace, Face } from './art'
import { Bazaar } from './Bazaar'
import { clock, dayIn, nowOf } from '../when'
import { Btn, myOffer, Say, Screen, statusLine, whoKey, wname } from './kit'
import { hush, speak, useMic } from './speech'

type Mood = 'awake' | 'rest' | 'happy'

export function AgentPanel({ side, line, mood = 'awake', say, children }: { side: Role; line: string; say?: string[]; mood?: Mood; children?: ReactNode }) {
  const t = useT(); const p = usePhone(); const s = useBackend(); const offer = side === 'worker' && myOffer(s) // a waiting job is the first thing the agent talks about
  return (
    <section className={`agentpanel ${mood}`}>
      <button type="button" className="ap-head" onClick={() => (offer ? p.go('offer', offer.id) : p.go('agent'))}>
        <span className="orb"><AgentFace side={side} size={46} mood={mood} /></span>
        <span className="ap-text"><h2>{t('my_agent')}<Sparkle /></h2><p>{line}</p></span>
      </button>
      {say && <Say lines={say} />}
      {side === 'customer' && <button type="button" className="micbtn" onClick={() => p.go('agent', 'mic')}><span><Microphone weight="fill" /></span>{t('talk_agent')}</button>}
      {children}
    </section>
  )
}

export function JobBargain({ j, side }: { j: Job; side: Role }) {
  const t = useT(); const s = useBackend(); const mine = side === 'worker'; const customer = s.customers[j.customer[0]]
  return <Bazaar side={side} acted topics={j.topics} bids={j.bids} shown={j.shown} about={{ ...j, customer }} live={j.phase === 'talking' && j.shown < j.topics.length + j.bids.length} face={mine ? customer?.look ?? 7 : workerById(j.workerId).look} name={mine ? t.pick(j.customer) : wname(t, j.workerId)} />
}

/** The customer's agent weighing up workers: what each one asks for an hour, then one clear top pick. */
export function Scouts({ j }: { j: Job }) {
  const t = useT(); const p = usePhone()
  return <ul className="talks scouts">{j.scouts.map(x => {
    const top = x.status === 'best'; const mine = x.workerId === j.workerId
    return (
      <WorkerRow key={x.workerId} id={x.workerId} className={top ? 'top' : x.no ? 'no' : x.status === 'no' ? 'near' : x.status} rate={x.rate} badge={top} onClick={() => (mine ? p.go('job', j.id) : p.go('card', x.workerId))}>
        {(x.status === 'talking' || x.status === 'waiting') && <TalkState status={x.status} />}
        {x.no && <em>{t(`sc_${x.no}`)}</em>}
      </WorkerRow>
    )
  })}</ul>
}
/** Before there is a job: good workers close by, with their usual price. The first one is the top pick. */
export function Nearby({ list }: { list: State['nearby'] }) {
  const t = useT(); const p = usePhone()
  return <ul className="talks scouts">{list.map((x, i) => <WorkerRow key={x.workerId} id={x.workerId} className={i ? 'near' : 'top'} badge={!i} rate={x.rate} onClick={() => p.go('card', x.workerId)}><small>{t(whoKey(workerById(x.workerId).trades[0]))}</small></WorkerRow>)}</ul>
}
function WorkerRow({ id, ...rest }: { id: string; className: string; rate?: number; badge?: boolean; onClick: () => void; children?: ReactNode }) {
  const t = useT(); const w = workerById(id)
  return <PickRow look={w.look} name={wname(t, id)} stars={<span className="cstars" role="img" aria-label={`${w.rating} ${t('stars')}`}><Star weight="fill" />{w.rating}</span>} km={w.km} {...rest} />
}
/** One person the agent is dealing with; the top pick is larger and green. The same row on both phones. */
export function PickRow({ look, name, stars, km, className, rate, badge, onClick, children }: { look: number; name: string; stars: ReactNode; km: number; className: string; rate?: number; badge?: boolean; onClick: () => void; children?: ReactNode }) {
  const t = useT()
  return (
    <li className={className}><button type="button" onClick={onClick}><Face look={look} size={badge ? 52 : 36} />
      <div>{badge && <em className="toppick"><Star weight="fill" />{t('top_pick')}</em>}<b>{name}</b><span className="wfacts">{stars}<small>{t('km', { n: km })}</small></span></div>
      <span className="ask-price">{rate ? <strong>{t.rate(rate)}</strong> : null}{children}</span></button></li>
  )
}
/** Where the talk stands, under the price. */
export function TalkState({ status }: { status: 'talking' | 'waiting' }) {
  const t = useT()
  return <em>{status === 'talking' ? <i className="dots"><b /><b /><b /></i> : <Clock weight="bold" />}{t(`st_${status}`)}</em>
}

/** The worker watching their agent talk to one customer's agent. */
const TURN = 2300 // long enough to read a question and its answer
/** Plays a conversation from its first word. Once everything is said it keeps counting, so the agents never freeze. */
function usePlay() {
  const [n, set] = useState(0)
  useEffect(() => { const x = setTimeout(() => set(n + 1), n ? TURN : 1100); return () => clearTimeout(x) }, [n])
  return n
}
function LiveTalk({ x, over }: { x: Talk; over: boolean }) {
  const s = useBackend(); const t = useT(); const n = usePlay()
  const all = x.topics.length + x.bids.length; const customer = s.customers[x.customer[0]]
  return <Bazaar side="worker" acted={false} topics={x.topics} bids={x.bids} shown={Math.min(n, all)} stuck={x.stuck && n >= x.topics.length} asking={!over && n > all && (n - all) % 2 === 1} about={{ ...x, workerId: 'akram', customer }} live face={customer?.look ?? 7} name={t.pick(x.customer)} />
}

export function TalkScreen({ id }: { id: string }) {
  const s = useBackend(); const t = useT(); const p = usePhone()
  const x = s.talks.find(y => y.id === id); const j = s.jobs.find(y => y.id === id)
  const offer = j?.phase === 'offer' && !j.workerYes
  const no = x?.breaks ?? myOffer(s)?.why?.others.find(o => o.id === id)?.no // a condition not met, or a better job elsewhere
  return (
    <Screen title={t('agents_talking')} foot={offer ? <Btn onClick={() => p.replace('offer', id)}>{t('see_job')}</Btn> : <Btn kind="soft" onClick={() => p.back()}>{t('ok')}</Btn>}>
      {j?.bids.length ? <JobBargain j={j} side="worker" /> : x ? <LiveTalk x={x} over={!!no} /> : <p className="empty">{t('agent_looking')}</p>}
      {no ? <div className="tip"><AgentFace side="worker" size={40} /><p><strong>{t('why_left')}</strong>{t(`no_${no}` as Key)}</p></div> : <p className="center lead">{t('can_close')}</p>}
    </Screen>
  )
}

/** The agent's reasons, on the job offer: what made this one the best, and one tap for the jobs it turned down. */
export function WhyThis({ why, km }: { why: Choice; km: number }) {
  const t = useT(); const [show, setShow] = useState(false); const [open, setOpen] = useState(false); const n = why.others.length
  return (
    <section className="why">
      <button type="button" className="why-head" aria-expanded={show} onClick={() => setShow(!show)}><i><Check /></i><h2>{t('why_this')}</h2><CaretRight /></button>
      {show && <>
      {n > 0 && <p>{t('why_checked', { n: n + 1 })}</p>}
      <ul className="why-yes">{why.yes.map(x => <li key={x}><i><Check /></i>{x === 'trust' ? t('pays_on_time') : t(`yes_${x}` as Key, { n: km })}</li>)}</ul>
      {n > 0 && <button type="button" className="why-more" aria-expanded={open} onClick={() => setOpen(!open)}>{t('why_others', { n })}<CaretRight /></button>}
      {open && <ul className="why-no">{why.others.map(o => <Other key={o.id} o={o} />)}</ul>}
      </>}
    </section>
  )
}
function Other({ o }: { o: Choice['others'][number] }) {
  const t = useT(); const c = useBackend().customers[o.customer[0]]
  const fact = o.no === 'pay' ? t.rate(o.rate) : o.no === 'far' ? t('km_away', { n: o.km }) : o.no === 'stars' ? `${c?.rating ?? ''} ${t('stars')}` : ''
  return <li><Face look={c?.look ?? 7} size={36} /><span><b>{t.pick(o.customer)}</b>{fact && <small>{fact}</small>}</span><em>{t(`no_${o.no}` as Key)}</em></li>
}

export function replyLine(r: AgentReply, t: T, s: State): string {
  const rs = t.rs(r.amount ?? 0)
  switch (r.kind) {
    case 'earned': return (r.need ?? 0) > 0 ? t('a_earned', { rs, left: t.rs(r.need!) }) : t('a_earned_full', { rs })
    case 'best': return t('a_best', { rs: t.rate(r.amount ?? 0) })
    case 'target': return t('a_target', { rs })
    case 'draft': return t('a_draft', { w: t(whoKey(r.trade!)), d: dayIn(t, r.at!, nowOf(s)), at: clock(t, r.at!) })
    case 'status': { const j = s.jobs.find(x => x.id === r.jobId); return j ? statusLine(j, t, nowOf(s)) : t('a_no_job') }
    case 'rating': return t('a_rating', { n: r.amount ?? 0 })
    default: return t(`a_${r.kind}` as Key)
  }
}
const ASK: Record<Role, Key[]> = { worker: ['q_earned', 'q_best', 'q_off', 'q_target', 'my_terms'], customer: ['q_painter', 'q_tap', 'q_status'] }

/** Talk to your own agent by voice, by tapping a ready question, or by typing. */
export function AgentScreen({ listen }: { listen: boolean }) {
  const p = usePhone(); const t = useT(); const s = useBackend(); const { chat, lang } = usePhoneState()
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [key] = useState(() => Symbol())
  const end = useRef<HTMLDivElement>(null)
  const send = async (words: string) => {
    if (!words.trim() || busy) return
    if (!s.online) return p.toast(t('offline_try'))
    setText(''); setBusy(true); hush(); mic.stop()
    p.set({ chat: [...p.get().chat, { me: words.trim() }] })
    const r = await backend.askAgent(p.role, words)
    p.set({ chat: [...p.get().chat, { r }] }); setBusy(false)
    speak([{ text: replyLine(r, t, backend.get()) }], lang, key)
  }
  const mic = useMic(lang, words => send(words), why => p.toast(t(`mic_${why}` as Key)))
  const tapMic = () => { hush(); if (mic.on) mic.stop(); else mic.start() }
  const first = useRef(listen)
  useEffect(() => { if (first.current) { first.current = false; tapMic() } return () => hush(key) }, []) // opened from the mic button
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [chat.length, busy])
  const act = (r: AgentReply) => {
    if (r.kind === 'best') return p.go('offer', r.jobId)
    if (r.kind === 'status') return p.go('job', r.jobId)
    if (r.kind === 'terms') return p.go('terms')
    p.set({ draft: { ...emptyDraft(), trade: r.trade!, sample: r.trade, guess: r.guess!, addons: r.addons!, safety: r.safety!, at: r.at!, budget: r.amount ?? null, note: r.note ?? '' } }); p.go('check')
  }
  const hello = t(p.role === 'worker' ? 'a_hello_w' : 'a_hello_c')
  return (
    <div className="screen agentscreen">
      <Screen title={t('my_agent')} foot={
        <form className="composer" onSubmit={e => { e.preventDefault(); send(text) }}>
          <input id={`ask-${p.role}`} value={text} dir="auto" maxLength={160} placeholder={t(mic.on ? 'listening' : 'type_here')} aria-label={t('type_here')} onChange={e => setText(e.target.value)} />
          {text.trim() ? <button type="submit" className="mic" aria-label={t('send')}><PaperPlane className="flip" /></button> : <button type="button" className={`mic ${mic.on ? 'on' : ''}`} aria-label={t('speak')} onClick={tapMic}><Microphone weight="fill" /></button>}
        </form>}>
        <button type="button" className={`bigorb ${mic.on ? 'on' : ''}`} onClick={tapMic} aria-label={t('speak')}><AgentFace side={p.role} size={chat.length ? 56 : 84} mood={mic.on ? 'happy' : 'awake'} /></button>
        <p className="center lead">{mic.on ? mic.partial || t('listening') : hello}</p>
        {chat.map((m, i) => m.me ? <p key={i} className="msg me" dir="auto">{m.me}</p> : (
          <div key={i} className="msg bot"><p>{replyLine(m.r!, t, s)}</p>{['best', 'draft', 'status', 'terms'].includes(m.r!.kind) && <button type="button" onClick={() => act(m.r!)}>{t(m.r!.kind === 'terms' ? 'my_terms' : 'see_job')}<CaretRight className="flip" /></button>}</div>
        ))}
        {busy && <div className="msg bot"><i className="dots"><b /><b /><b /></i></div>}
        <div className="asks">{ASK[p.role].map(k => <button type="button" key={k} onClick={() => send(t(k))}>{t(k)}</button>)}</div>
        <div ref={end} />
      </Screen>
    </div>
  )
}
