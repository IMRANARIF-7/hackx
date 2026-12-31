// A new job on one screen. The agent reads it out and asks for the hours, then sums up and asks for a yes. Tap or say each answer.
import { useEffect, useRef, useState } from 'react'
import { backend, MIN_HOURS } from '../backend/mock'
import type { Job } from '../backend/types'
import { useBackend, usePhone, useT } from '../phone'
import { AgentFace, Face, Scene } from '../ui/art'
import { areaName } from '../ui/AreaMap'
import { replyLine, WhyThis } from '../ui/Agent'
import { Draw, rideFor, TimePic } from '../ui/drawings'
import { Check, Minus, Plus, Star } from '../ui/icons'
import { earned, myJobs, Ring, Sheet, tradeKey } from '../ui/kit'
import { Lahore } from '../ui/Lahore'
import { hush, speak } from '../ui/speech'
import { hourOnly, dayName, nowOf, slotOf, whenName } from '../when'
import { answerIn, MAX_HOURS } from './hear'
import { Answers, Go, Hearing, Moment, Stage, useEar, useVoice, Waiting } from '../ui/parts'

export function Offer({ id }: { id: string }) {
  const s = useBackend(); const t = useT(); const p = usePhone()
  const j = s.jobs.find(x => x.id === id); const before = useRef(j ? earned(s, j.at) : 0)
  const mine = !!j && j.workerId === 'akram'; const home = <Go onClick={() => p.tab('home')}>{t('ok')}</Go>
  if (mine && j.phase === 'booked' && j.workerYes) return <Celebrate j={j} from={before.current} />
  if (!mine || j.phase !== 'offer') return <Moment title={t('offer_gone')} foot={home}><p>{t('offer_gone_sub')}</p></Moment>
  if (j.workerYes) return <Moment title={t('bz_asking', { w: t.pick(j.customer) })} foot={home}><Waiting /></Moment>
  return <Decide key={j.id} j={j} />
}

function Decide({ j }: { j: Job }) {
  const t = useT(); const p = usePhone(); const s = useBackend(); const c = s.customers[j.customer[0]]; const say = useVoice()
  const [hours, setHours] = useState(Math.max(MIN_HOURS, Math.min(MAX_HOURS, j.guess))); const [why, setWhy] = useState(false)
  const [step, setStep] = useState<'hours' | 'confirm'>('hours'); const [reply, setReply] = useState('')
  const reasons = j.why?.yes ?? []; const now = nowOf(s)
  const sumUp = (h: number) => t('sum_up', { h: t.hours(h), rs: t.rs(h * j.rate) })
  useEffect(() => {
    hush()
    say(t(tradeKey(j.trade)), t.rate(j.rate), whenName(t, j.at, now), areaName(t, j.place), t('km_away', { n: j.km }), t.pick(j.customer), ...(c?.rating ? [`${c.rating} ${t('stars')}`] : []), ...(c?.paysOnTime ? [t('pays_on_time')] : []),
      ...(reasons.includes('pay') ? [t('yes_pay')] : []), ...(j.why?.terms ? [t('terms_ok')] : []), t('ask_hours'))
  }, [])
  const change = (h: number) => { const n = Math.max(MIN_HOURS, Math.min(MAX_HOURS, h)); setHours(n); setReply(''); hush() }
  const pick = (h: number) => { const n = Math.max(MIN_HOURS, Math.min(MAX_HOURS, h)); setHours(n); setReply(''); setStep('confirm'); say(sumUp(n)) }
  const yes = () => { say(t('asking_customer')); backend.workerAnswer(j.id, true, hours) }
  const no = () => { p.tab('home'); p.toast(t('refused_say')); speak([{ text: t('refused_say') }], t.lang, Symbol()); backend.workerAnswer(j.id, false) }
  const ear = useEar(async (words, others) => {
    const a = [words, ...others].map(w => answerIn(w, t.lang)).find(x => x !== null) ?? null
    if (typeof a === 'number') return pick(a)
    if (a === 'no') return no()
    if (a === 'yes') return step === 'hours' ? pick(hours) : yes()
    const r = replyLine(await backend.askAgent('worker', words), t, backend.get()) // any other question goes to the agent
    setReply(r); say(r)
  })
  return (
    <Stage className="w-offer" pic={<Scene trade={j.trade} photo={j.photo} />} foot={<Answers onNo={no} no={t('refuse')} onYes={step === 'hours' ? () => pick(hours) : yes} yes={t(step === 'hours' ? 'ok' : 'accept')} onMic={ear.tap} />}>
      <h1 className="w-pay" aria-live="polite"><Draw name="cash" size={74} />{t.rs(hours * j.rate)}</h1>
      <p className="w-asks1" aria-live="polite"><AgentFace side="worker" size={46} mood="happy" /><strong>{reply || (step === 'hours' ? t('ask_hours') : sumUp(hours))}</strong></p>
      <div className="w-hours" role="group" aria-label={t('ask_hours')}>
        <button type="button" aria-label={t('less')} disabled={hours <= MIN_HOURS} onClick={() => change(hours - 1)}><Minus /></button>
        <p><strong>{t.hours(hours)}</strong><small>{t.rate(j.rate)}</small></p>
        <button type="button" aria-label={t('more')} disabled={hours >= MAX_HOURS} onClick={() => change(hours + 1)}><Plus /></button>
      </div>
      <ul className="w-facts">
        <li><TimePic slot={slotOf(j.at)} size={74} /><b>{dayName(t, j.at, now)}</b><b>{hourOnly(t, j.at)}</b></li>
        <li><i className="w-dot"><Draw name={rideFor(j.km)} size={56} /></i><b>{t('km', { n: j.km })}</b><b dir="auto">{areaName(t, j.place)}</b></li>
        <li><button type="button" aria-label={`${t.pick(j.customer)}. ${t('customer_card')}`} onClick={() => p.go('customer', j.customer[0])}><Face look={c?.look ?? 7} size={74} /><b>{t.pick(j.customer)}</b><b>{c?.rating ? <><Star />{c.rating.toFixed(1)}</> : t('new_short')}</b></button></li>
      </ul>
      <div className="w-tags">{c?.paysOnTime && <span className="good"><Check />{t('pays_on_time')}</span>}{j.why && <button type="button" onClick={() => { hush(); setWhy(true) }}>{t('w_why')}</button>}</div>
      <Hearing ear={ear} title={t('w_yes_no')} />
      {why && j.why && <Sheet onClose={() => setWhy(false)}><WhyThis why={j.why} km={j.km} open />{j.why.terms && <p className="w-met"><Check />{t('terms_ok')}</p>}<p className="center">{t('after_yes')}</p><button type="button" className="w-plain" onClick={() => p.go('talks')}>{t('agents_talking')}</button><Go onClick={() => setWhy(false)}>{t('ok')}</Go></Sheet>}
    </Stage>
  )
}

function Celebrate({ j, from }: { j: Job; from: number }) {
  const s = useBackend(); const t = useT(); const p = usePhone(); const say = useVoice()
  const sum = earned(s, j.at); const full = sum >= s.me.target; const rest = t(full ? 'agent_done' : 'more_needed', { rs: t.rs(Math.max(0, s.me.target - sum)) }); const head = t(full ? 'day_full_big' : 'job_confirmed')
  useEffect(() => { say(head, rest) }, []) // the agent brings the good news
  const parts = [...myJobs(s, j.at).filter(x => x.id !== j.id).map(x => x.price), j.price]
  return <div className="w-with party"><Lahore time="morning" /><Moment tone="sun" title={head} foot={<Go onClick={() => p.tab('home')}>{t('ok')}</Go>} pic={<Ring parts={parts} target={s.me.target} from={from}><Check /><strong>{t.rs(sum)}</strong></Ring>}><p>{rest}</p></Moment></div>
}
