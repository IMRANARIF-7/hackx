// Two agents talking at a Lahore chai stall. First they settle the time, the place, the work and the trust; then they bargain and shake hands.
// What they say comes from the job itself, so any list of topics and bids from the backend can be acted out.
import type { ReactNode } from 'react'
import type { Addon, Bid, CustomerInfo, Place, Terms, Topic, Trade } from '../backend/types'
import { workerById } from '../backend/mock'
import type { Key, T } from '../i18n'
import { useBackend, useT, type Role } from '../phone'
import { nowOf, whenName } from '../when'
import { areaName } from './AreaMap'
import { AgentFigure, type Mood } from './Avatar'
import { Briefcase, Check, ClipboardList, Clock, MapPin, ShieldCheck, Wallet, X } from './icons'
import { Face } from './art'
import { tradeKey } from './kit'

export interface About { trade: Trade; at: number; place: Place; km: number; addons: Addon[]; workerId: string; customer?: CustomerInfo }
type Pose = 'wait' | 'ask' | 'yes' | 'no' | 'leave' | 'think' | 'shake'
const MOOD: Record<Pose, Mood> = { wait: 'awake', ask: 'talk', yes: 'happy', no: 'firm', leave: 'firm', think: 'rest', shake: 'happy' }
const ICON: Record<Topic | 'price', ReactNode> = { time: <Clock weight="fill" />, place: <MapPin weight="fill" />, work: <Briefcase weight="fill" />, terms: <ClipboardList weight="fill" />, trust: <ShieldCheck weight="fill" />, price: <Wallet weight="fill" /> }

/** What the worker's agent asks for. It never says his lowest pay. */
const termsAsked = (t: T, x: Terms | null) => {
  const comma = t.lang === 'ur' ? '، ' : ', '; const end = t.lang === 'ur' ? '؟' : '?'
  return x ? `${x.slots.length > 2 ? t('any_time') : x.slots.map(s => t(s)).join(comma)}${comma}${t('km_upto', { n: x.maxKm })}${end}` : t('my_terms')
}
/** Who asks, the question and the answer. */
function exchange(t: T, x: Topic, a: About, now: number, done: number, busy: boolean, terms: Terms | null): { by: Role; q: string; a: string } {
  switch (x) {
    case 'time': return { by: 'customer', q: `${whenName(t, a.at, now)}?`, a: t(busy ? 'tk_busy' : 'tk_free') }
    case 'place': return { by: 'worker', q: t('tk_where'), a: `${areaName(t, a.place)}, ${t('km_away', { n: a.km })}` }
    case 'work': return { by: 'customer', q: `${t(tradeKey(a.trade))}${a.addons[0] ? ` · ${t(`a_${a.addons[0]}` as Key)}` : ''}?`, a: t('tk_done', { n: done }) }
    case 'terms': return { by: 'worker', q: termsAsked(t, terms), a: t('tk_terms') }
    default: return { by: 'worker', q: t('tk_pays'), a: t('tk_trust', { n: a.customer?.jobs ?? 0, r: a.customer?.rating ?? '' }) }
  }
}

/** `asking` is true while the other agent checks with its own person. `acted` is false for talks that only show where things stand, so nobody walks off and stays away. */
export function Bazaar({ side, topics, bids, shown, about, live, acted, stuck, asking, face, name }: { side: Role; topics: Topic[]; bids: Bid[]; shown: number; about: About; live: boolean; acted: boolean; stuck?: boolean; asking?: boolean; face: number; name: string }) {
  const t = useT(); const s = useBackend(); const other: Role = side === 'worker' ? 'customer' : 'worker'
  const said = bids.slice(0, Math.max(0, shown - topics.length)); const n = said.length; const last = said[n - 1]
  const settled = Math.min(shown, topics.length); const topic = !n && shown > 0 ? topics[settled - 1] : null
  const agreed = n > 0 && (!live || (n > 1 && last.price === said[n - 2].price))
  const talk = topic && exchange(t, topic, about, nowOf(s), about.workerId === 'akram' ? s.me.jobsDone : workerById(about.workerId).jobsDone, !!stuck, s.me.terms)
  const line: Key = n === 1 ? 'bz_first' : last?.who === 'worker' ? 'bz_worth' : 'bz_more'
  const reply: Key = n === 1 ? 'bz_low' : last?.who === 'worker' && acted ? 'bz_leave' : 'bz_think'
  const pose = (who: Role): Pose => {
    if (agreed) return 'shake'
    if (asking) return who === side ? 'wait' : 'think'
    if (talk) return talk.by === who ? 'ask' : stuck ? 'no' : 'yes'
    if (!n) return 'wait'
    if (last.who === who) return 'ask'
    if (n === 1) return 'no'
    return who === 'customer' && acted ? 'leave' : 'think'
  }
  const bubble = (who: Role, at: string) => {
    if (agreed) return null
    if (asking) return who !== side && <p key="asking" className={`bz-say ${at}`}><b>{t('bz_asking', { w: name })}</b><i className="dots"><b /><b /><b /></i></p>
    if (talk) return talk.by === who ? <p key={`q${settled}`} className={`bz-say ${at}`}><b>{talk.q}</b></p> : <p key={`a${settled}`} className={`bz-say ${at} late`}><b>{talk.a}</b></p>
    if (!n) return who === side && <p className={`bz-say ${at}`}><b>{t('bz_salam')}</b></p>
    return last.who === who ? <p key={n} className={`bz-say ${at} price`}><small>{t(line)}</small><b>{t.rate(last.price)}</b></p> : <p key={`r${n}`} className={`bz-say ${at} late`}><b>{t(reply)}</b></p>
  }
  const steps: (Topic | 'price')[] = [...topics, 'price']
  return (
    <div className="bz-wrap">
      <div className={`bz ${agreed ? 'agreed' : ''}`} aria-live="polite">
        <Stall />
        {([[side, 'start'], [other, 'end']] as const).map(([who, at]) => <div key={who} className={`bz-bot ${at} ${pose(who)}`} aria-hidden="true"><div className="bz-body"><AgentFigure side={who} mood={MOOD[pose(who)]} /></div></div>)}
        <Counter full={agreed ? 1 : shown / (topics.length + Math.max(bids.length, 4))} hot={agreed} />
        {bubble(side, 'start')}{bubble(other, 'end')}
        {agreed && <p className="bz-say deal"><small>{t('bz_deal')}</small><b>{t.rate(last.price)}</b></p>}
      </div>
      <div className="bz-names"><span>{t('my_agent')}</span><span><Face look={face} size={22} />{t('agent_of', { w: name })}</span></div>
      <ol className="bz-steps">{steps.map((x, i) => {
        const bad = !!stuck && i === settled - 1
        const state = bad ? 'bad' : x === 'price' ? (agreed ? 'done' : n ? 'now' : '') : i < settled ? 'done' : i === settled && !n ? 'now' : ''
        return <li key={x} className={state}><i>{ICON[x]}{state === 'done' && <em><Check /></em>}{bad && <em><X /></em>}</i><span>{t(`tp_${x}` as Key)}</span></li>
      })}</ol>
      {n > 0 && <ol className="bz-trail" aria-label={t('bz_prices')}>{said.map((b, i) => <li key={i} className={`bid ${b.who} ${agreed && i === n - 1 ? 'deal' : ''}`}>{agreed && i === n - 1 && <Check />}{t.rs(b.price)}</li>)}{live && !agreed && <li className="bid ghost"><i className="dots"><b /><b /><b /></i></li>}</ol>}
    </div>
  )
}

/** The two agents at the stall, with one line said by the worker's. A still picture for the top of a screen. */
export function StallPicture({ say }: { say: string }) {
  return (
    <div className="bz bz-still" aria-hidden="true"><Stall />
      <div className="bz-bot start yes"><div className="bz-body"><AgentFigure side="worker" mood="happy" /></div></div><div className="bz-bot end ask"><div className="bz-body"><AgentFigure side="customer" mood="talk" /></div></div>
      <Counter full={.5} hot={false} /><b>{say}</b>
    </div>
  )
}

const STRIPE = 34
/** Slightly out of focus, so the two agents stay in front. */
function Stall() {
  return (
    <svg className="bz-back" viewBox="0 0 340 330" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><linearGradient id="bz-wall" x2="0" y2="1"><stop offset="0" stopColor="#FBE6C6" /><stop offset="1" stopColor="#E9BD8B" /></linearGradient><radialGradient id="bz-lamp"><stop offset="0" stopColor="#FFF6D8" stopOpacity=".95" /><stop offset="1" stopColor="#FFF6D8" stopOpacity="0" /></radialGradient></defs>
      <rect width="340" height="330" fill="url(#bz-wall)" /><circle cx="170" cy="120" r="150" fill="url(#bz-lamp)" />
      <g fill="#D9A06C" fillOpacity=".45"><path d="M-14 330V170c14-30 60-30 74 0v160zM280 330V170c14-30 60-30 74 0v160z" /></g>
      <g opacity=".75"><rect x="112" y="196" width="116" height="6" rx="2" fill="#A86B38" /><rect x="120" y="172" width="16" height="24" rx="4" fill="#A9CDB9" /><rect x="142" y="178" width="16" height="18" rx="4" fill="#EBC27A" /><rect x="164" y="170" width="18" height="26" rx="4" fill="#DB9A84" /><rect x="190" y="178" width="13" height="18" rx="3" fill="#FFF8EA" /><rect x="207" y="178" width="13" height="18" rx="3" fill="#FFF8EA" /></g>
      {Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${i * STRIPE} 0h${STRIPE}v22a${STRIPE / 2} 11 0 0 1-${STRIPE} 0z`} fill={i % 2 ? '#FFF6E6' : '#C9694A'} />)}<rect width="340" height="12" fill="#000" fillOpacity=".08" />
    </svg>
  )
}

/** The glasses fill a little with everything they settle, and steam at the end. */
function Counter({ full, hot }: { full: number; hot: boolean }) {
  const h = 20 * Math.min(1, full)
  const glass = (x: number) => <g transform={`translate(${x} 6)`}><ellipse cx="10" cy="29" rx="13" ry="3" fill="#000" fillOpacity=".18" /><path className="bz-tea" d={`M2.500 ${26 - h}h15l-1.500 ${h}h-12z`} fill="url(#bz-chai)" /><path d="M0 0h20l-2.600 28h-14.800z" fill="#fff" fillOpacity=".28" stroke="#fff" strokeOpacity=".85" strokeWidth="1.300" /><path d="M4 3l1.500 20" stroke="#fff" strokeOpacity=".8" strokeWidth="2" strokeLinecap="round" /></g>
  return (
    <svg className={`bz-counter ${hot ? 'hot' : ''}`} viewBox="0 0 340 92" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs><linearGradient id="bz-wood" x2="0" y2="1"><stop offset="0" stopColor="#B9763E" /><stop offset="1" stopColor="#7C4A22" /></linearGradient><linearGradient id="bz-chai" x2="1"><stop offset="0" stopColor="#D08A4C" /><stop offset="1" stopColor="#A9622B" /></linearGradient></defs>
      <rect y="30" width="340" height="62" fill="url(#bz-wood)" /><rect y="30" width="340" height="9" fill="#E0A46A" /><rect y="39" width="340" height="4" fill="#000" fillOpacity=".16" />
      <g className="bz-steam" fill="none" stroke="#fff" strokeWidth="2.500" strokeLinecap="round"><path d="M72 2q-5-5 0-10t0-10" /><path d="M268 2q-5-5 0-10t0-10" /></g>
      {glass(62)}{glass(258)}
    </svg>
  )
}
