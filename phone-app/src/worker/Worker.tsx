import { CaretRight, Check, Clock, MapPin, MapTrifold, Phone as PhoneIcon, SpeakerHigh, Stop, Wallet } from '../ui/icons'
import { useEffect, useRef, useState } from 'react'
import { backend, CONNECTED, workerById, isSample } from '../backend/mock'
import type { Job, Talk, WhyNot } from '../backend/types'
import { clock, dayName, dayStart, MIN, nowOf, ringDay, sameDay, whenName } from '../when'
import { CONFIG } from '../config'
import { useBackend, usePhone, usePhoneState, useT } from '../phone'
import { AgentFace, Face, Scene } from '../ui/art'
import { Lahore } from '../ui/Lahore'
import type { Key, T } from '../i18n'
import { PickRow, TalkState, AgentPanel, AgentScreen, TalkScreen } from '../ui/Agent'
import { CustomerCard } from '../ui/CustomerCard'
import { Btn, CancelSheet, Call, earned, Listen, myJobs, myOffer, CustomerStars, News, NextJob, Stars, Ring, Screen, tradeKey, useSay, whoKey, YesNo } from '../ui/kit'
import { areaName, mapUrl } from '../ui/AreaMap'
import { HunarCard } from '../ui/HunarCard'
import { Settings } from '../start/Start'
import { hush, speak } from '../ui/speech'
import { OfferChat } from './OfferChat'
import { TermsChat, TermsStrip } from './Terms'
import { CalendarBtn, DayPlan } from './DayPlan'

const talkLine = (t: T, n: number) => (n === 1 ? t('talking_1') : t('talking_n', { n }))

export function WorkerApp() {
  const { stack } = usePhoneState(); const t = useT()
  const r = stack[stack.length - 1]
  switch (r.name) {
    case 'offer': return <Offer key={r.id} id={r.id!} />
    case 'job': return <JobScreen key={r.id} id={r.id!} />
    case 'work': return <Work />
    case 'news': return <AllNews />
    case 'agent': return <AgentScreen listen={r.id === 'mic'} />
    case 'calendar': return <DayPlan />
    case 'terms': return <TermsChat />
    case 'talk': return <TalkScreen key={r.id} id={r.id!} />
    case 'customer': return <Screen title={t('customer_card')}><CustomerCard name={r.id!} /></Screen>
    case 'card': return <Screen title={t('hunar_card')} tabs><HunarCard id="akram" full /><Settings /></Screen>
    default: return <Home />
  }
}

function AllNews() { const s = useBackend(); const t = useT(); return <Screen title={t('news')} tabs><News items={s.workerFeed} even /></Screen> }

function Home() {
  const s = useBackend(); const t = useT(); const p = usePhone()
  const day = ringDay(s, 'akram'); const today = sameDay(day, nowOf(s))
  const jobs = myJobs(s, day); const sum = earned(s, day); const left = Math.max(0, s.me.target - sum)
  const offer = myOffer(s)
  const full = left === 0
  const talks = s.talks.slice(0, 2) // never more than two on the home screen
  const top = talks.find(x => x.top); const fits = talks.filter(x => !x.breaks && (!CONNECTED || x.status === 'talking')).length
  const resting = !s.me.available || full || !s.me.verified
  const agentLine = !s.me.verified ? t('agent_waits_ngo') : full ? t('agent_done') : !s.me.available ? t('agent_resting') : offer ? t('best_found') : fits ? talkLine(t, fits) : t('agent_looking')
  return (
    <Screen tabs>
      <header className="hero yellow">
        <div className="hero-top"><button type="button" className="avatar" aria-label={t('my_card')} onClick={() => p.tab('card')}><Face look={0} size={44} /></button><span>{s.me.isNew ? t('salam', { name: t(whoKey(s.me.trade)) }) : t('salam', { name: t.pick(workerById('akram').name) })}</span><CalendarBtn /><Listen /></div>
        <div className="dayrow">
          <h1>{t(today ? 'aaj_ka_din' : 'kal_ka_din')}</h1>
          <TalkingRing parts={jobs.map(j => j.price)} target={s.me.target} words={full ? t('ring_full', { rs: t.rs(sum) }) : t(today ? 'ring_aaj' : 'ring_kal', { rs: t.rs(sum), left: t.rs(left) })} />
          <p className={full ? 'left done' : 'left'}>{sum > 0 && <><b><Check weight="bold" />{t.rs(sum)}</b><i /></>}{full ? t('day_full') : t('more_needed', { rs: t.rs(left) })}</p>
        </div>
        <Lahore time="morning" />
      </header>

      <div className="body">
        {!s.me.verified && <div className="tip brickish"><Face look={4} size={52} /><p><strong>{t('ngo_check')}</strong>{t('ngo_check_sub')}</p></div>}
        {offer && <BestJob j={offer} />}
        <AgentPanel side="worker" say={!resting && top ? [t('top_pick_is', { w: t.pick(top.customer) }), t.rate(top.rate), t('km_away', { n: top.km })] : undefined} mood={resting ? 'rest' : offer ? 'happy' : 'awake'} line={agentLine}>
          {s.me.verified && <TermsStrip />}
          {!resting && talks.length > 0 && <ul className="talks scouts">{talks.map(x => <TalkRow key={x.id} x={x} no={offer?.why?.others.find(o => o.id === x.id)?.no} />)}</ul>}
        </AgentPanel>
        {s.me.verified && !today && !full && <section className="ask"><h2>{t('want_work')}</h2><div className="seg"><button type="button" aria-pressed={s.me.available} onClick={() => backend.setAvailable(true)}>{t('yes')}</button><button type="button" aria-pressed={!s.me.available} onClick={() => backend.setAvailable(false)}>{t('no')}</button></div></section>}
        <NextJob />
      </div>
    </Screen>
  )
}

/** The day's ring. No words inside: tap it and it says what is earned and what is left. */
function TalkingRing({ parts, target, words }: { parts: number[]; target: number; words: string }) {
  const [on, tap] = useSay([words])
  return <button type="button" className={`ringbtn ${on ? 'on' : ''}`} onClick={tap} aria-label={words}><Ring size={126} parts={parts} target={target}>{on ? <Stop weight="fill" /> : <SpeakerHigh weight="fill" />}</Ring></button>
}

function TalkRow({ x, no }: { x: Talk; no?: WhyNot }) {
  const t = useT(); const p = usePhone(); const s = useBackend(); const look = s.customers[x.customer[0]]?.look ?? 7
  const open = s.jobs.some(j => j.id === x.id && j.phase === 'talking') // still bargaining, so no price yet
  const off = no ? `no_${no}` as const : x.breaks ? `no_${x.breaks}` as Key : x.status === 'low' ? 'st_low' : null
  return (
    <PickRow look={look} name={t.pick(x.customer)} stars={<CustomerStars name={x.customer[0]} />} km={x.km} className={off ? 'no' : `${x.top ? 'top ' : ''}${x.status}`} badge={x.top && !off} rate={open ? undefined : x.rate} onClick={() => p.go('talk', x.id)}>
      {off ? <em>{t(off)}</em> : (x.status === 'talking' || x.status === 'waiting') && <TalkState status={x.status} />}
    </PickRow>
  )
}

function BestJob({ j }: { j: Job }) {
  const t = useT(); const p = usePhone()
  return (
    <button type="button" className="bestjob" onClick={() => p.go('offer', j.id)}>
      <Scene trade={j.trade} photo={j.photo} /><span className="bj-text"><b>{t('best_job')}</b></span><span className="bj-go">{t('want_it')}</span>
    </button>
  )
}

/** Who is asking for the work, with the stars other workers gave. */
function Asker({ j }: { j: Job }) {
  const t = useT(); const p = usePhone(); const c = useBackend().customers[j.customer[0]]
  return (
    <button type="button" className="asker" onClick={() => p.go('customer', j.customer[0])}><Face look={c?.look ?? 7} size={44} /><div><h3>{t.pick(j.customer)}</h3><p><CustomerStars name={j.customer[0]} />{!!c?.jobs && <span>{t('jobs_given', { n: c.jobs })}</span>}</p></div>{c?.paysOnTime && <em className="tag"><Check />{t('pays_on_time')}</em>}<CaretRight className="flip" /></button>
  )
}

function Facts({ j }: { j: Job }) {
  const t = useT(); const s = useBackend()
  return (
    <ul className="facts">
      <li><Clock weight="fill" /><span><b>{whenName(t, j.at, nowOf(s))}</b>{j.hours > 0 && <small>{t.hours(j.hours)} × {t.rs(j.rate)}</small>}</span></li>
      <li><MapPin weight="fill" /><span><b>{t('km_away', { n: j.km })}</b><small dir="auto">{areaName(t, j.place)}{j.phase !== 'offer' && j.place.detail && `, ${j.place.detail}`}</small>{j.phase === 'offer' && <small>{t('after_yes')}</small>}</span></li>
    </ul>
  )
}

function Offer({ id }: { id: string }) {
  const s = useBackend(); const t = useT(); const p = usePhone()
  const j = s.jobs.find(x => x.id === id)
  const before = useRef(j ? earned(s, j.at) : 0)
  const ok = !!j && j.workerId === 'akram'

  if (ok && j.phase === 'booked' && j.workerYes) return <Celebrate j={j} from={before.current} />
  if (!ok || j.phase !== 'offer') return (
    <Screen title={t('best_job')} foot={<Btn onClick={() => p.tab('home')}>{t('ok')}</Btn>}>
      <div className="big-msg"><AgentFace side="worker" size={88} /><h2>{t('offer_gone')}</h2><p>{t('offer_gone_sub')}</p></div>
    </Screen>
  )
  return <OfferChat j={j} asker={<Asker j={j} />} />
}

function Celebrate({ j, from }: { j: Job; from: number }) {
  const s = useBackend(); const t = useT(); const p = usePhone()
  const sum = earned(s, j.at); const full = sum >= s.me.target
  const [key] = useState(() => Symbol())
  useEffect(() => { speak([{ text: t(full ? 'day_full_big' : 'job_confirmed') }, { text: t(full ? 'agent_done' : 'more_needed', { rs: t.rs(Math.max(0, s.me.target - sum)) }) }], t.lang, key); return () => hush(key) }, []) // the agent brings the good news
  const parts = [...myJobs(s, j.at).filter(x => x.id !== j.id).map(x => x.price), j.price]
  return (
    <Screen tone="yellow" className="party" foot={<Btn onClick={() => p.tab('home')}>{t('ok')}</Btn>}>
      <div className="party-in"><Ring parts={parts} target={s.me.target} size={208} from={from}><strong>{t.rs(sum)}</strong><small>{t('of_rs', { rs: t.rs(s.me.target) })}</small></Ring>
        <h1>{t(full ? 'day_full_big' : 'job_confirmed')}</h1><p>{t(full ? 'agent_done' : 'more_needed', { rs: t.rs(Math.max(0, s.me.target - sum)) })}</p><Listen big /></div>
      <Lahore time="morning" />
    </Screen>
  )
}

function Work() {
  const s = useBackend(); const t = useT(); const p = usePhone()
  const now = nowOf(s); const ring = ringDay(s, 'akram'); const jobs = myJobs(s); const left = s.me.target - earned(s, ring)
  const days = [...new Set([ring, ...jobs.map(j => dayStart(j.at))])].sort((a, b) => a - b)
  return (
    <Screen title={t('work')} tabs action={<CalendarBtn />}>
      {!jobs.length ? <div className="big-msg"><AgentFace side="worker" size={88} /><h2>{t('no_work_yet')}</h2><p>{t(s.me.verified ? 'no_work_sub' : 'agent_waits_ngo')}</p></div> : days.map(day => <section key={day} className="dayjobs"><h2>{dayName(t, day, now)}</h2><ul className="joblist">
        {jobs.filter(j => sameDay(j.at, day)).map(j => <li key={j.id}><button type="button" onClick={() => p.go('job', j.id)}><Scene trade={j.trade} photo={j.photo} /><span className="jl-text"><small>{clock(t, j.at)}</small><b>{t(tradeKey(j.trade))}</b><small>{areaName(t, j.place)}</small></span><span className="jl-end"><strong>{t.rs(j.price)}</strong><PhaseTag j={j} /></span></button></li>)}
        {day === ring && left > 0 && !sameDay(day, now) && <li className="hole"><AgentFace side="worker" size={44} /><span><b>{t('more_needed', { rs: t.rs(left) })}</b><small>{t('empty_slot')}</small></span></li>}
      </ul></section>)}
    </Screen>
  )
}
function PhaseTag({ j }: { j: Job }) { const t = useT(); return <em className={`tag ${j.phase}`}>{t(`ph_${j.phase as 'booked' | 'working' | 'finished' | 'paid'}`)}</em> }

function JobScreen({ id }: { id: string }) {
  const s = useBackend(); const t = useT(); const p = usePhone(); const [ask, setAsk] = useState(false)
  const j = s.jobs.find(x => x.id === id)
  if (!j || j.workerId !== 'akram' || !['booked', 'working', 'finished', 'paid'].includes(j.phase)) return (
    <Screen title={t('work')} foot={<Btn onClick={() => p.tab('home')}>{t('ok')}</Btn>}><div className="big-msg"><AgentFace side="worker" size={88} /><h2>{t('offer_gone')}</h2><p>{t('offer_gone_sub')}</p></div></Screen>
  )
  const askMoney = j.phase === 'finished' && j.pay === 'cash' && !j.moneyMissing && j.customerPaid
  const foot = j.phase === 'booked' && sameDay(j.at, nowOf(s)) ? <Btn kind="yes" icon={<MapPin weight="fill" />} onClick={() => backend.workerArrived(id)}>{t('arrived')}</Btn>
    : j.phase === 'working' ? <Btn kind="yes" icon={<Check weight="bold" />} onClick={() => backend.workerFinished(id)}>{t('finished')}</Btn>
      : askMoney ? <><h2 className="footq">{t('got_money', { rs: t.rs(j.price) })}</h2><YesNo yes={t('yes_got')} no={t('no_got')} onYes={() => backend.workerGotCash(id, true)} onNo={() => backend.workerGotCash(id, false)} /></>
        : undefined
  return (
    <Screen title={t(tradeKey(j.trade))} foot={foot}>
      <Scene trade={j.trade} photo={j.photo} />
      <div className="payline"><strong>{t.rs(j.price)}</strong><PhaseTag j={j} /></div>
      <Asker j={j} />
      {j.phase === 'paid' && <div className="tip good"><Wallet weight="fill" /><p><strong>{t('w_paid', { rs: t.rs(j.price) })}</strong></p></div>}
      {j.phase === 'paid' && !isSample(j.id) && <div className="ratebox"><h2>{j.customerStars ? t('you_rated', { n: j.customerStars }) : t('how_was_customer', { c: t.pick(j.customer) })}</h2>{j.customerStars ? <Stars n={j.customerStars} /> : <Stars n={0} onPick={n => backend.rateCustomer(id, n)} />}</div>}
      {j.phase === 'finished' && !j.customerPaid && !j.moneyMissing && <div className="tip"><AgentFace side="worker" size={48} /><p><strong>{t('wait_money')}</strong></p></div>}
      {j.moneyMissing && <div className="tip brickish"><AgentFace side="worker" size={48} /><p><strong>{t('no_money_help')}</strong></p></div>}
      {j.moneyMissing && <Call to={CONFIG.ngoPhone} label={t('call_ngo')} />}
      <Facts j={j} />
      {j.phase !== 'paid' && <div className="two"><a className="btn soft" href={`tel:${CONFIG.otherPhone}`}><PhoneIcon weight="fill" /><span>{t('call')}</span></a><a className="btn soft" target="_blank" rel="noreferrer" href={mapUrl(j.place)}><MapTrifold weight="fill" /><span>{t('map')}</span></a></div>}
      {j.phase === 'booked' && <Btn kind="quiet" onClick={() => setAsk(true)}>{t('cant_go')}</Btn>}
      {j.phase === 'booked' && j.at > nowOf(s) + 15 * MIN && <button type="button" className="testlink" onClick={() => backend.demo.jump(id)}>{t('go_tomorrow')}</button>}
      {ask && <CancelSheet onClose={() => setAsk(false)} onYes={() => { backend.workerCancel(id); p.tab('home') }} />}
    </Screen>
  )
}
