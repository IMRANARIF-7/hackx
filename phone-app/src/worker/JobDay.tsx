// One job from the way there to the stars: always one picture and one button.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { backend, isSample, workerById } from '../backend/mock'
import type { Job } from '../backend/types'
import { CONFIG } from '../config'
import { useBackend, usePhone, useT } from '../phone'
import { Face, Scene, TradePic } from '../ui/art'
import { areaName, mapUrl } from '../ui/AreaMap'
import { Draw, TimePic } from '../ui/drawings'
import { Check, MapPin, Phone as PhoneIcon, Star } from '../ui/icons'
import { CancelSheet } from '../ui/kit'
import { Lahore } from '../ui/Lahore'
import { hourOnly, dayName, MIN, nowOf, sameDay, slotOf } from '../when'
import { Answers, Go, Moment, RouteMap, Stage, Waiting } from '../ui/parts'

const Plane = () => <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path d="M20.500 3.500L3.500 10.600l7 2.900 2.900 7z" fill="currentColor" stroke="currentColor" strokeWidth="1.600" strokeLinejoin="round" /></svg>
const NgoCall = () => { const t = useT(); return <a className="w-go" href={`tel:${CONFIG.ngoPhone}`}><PhoneIcon weight="fill" /><span>{t('call_ngo')}</span></a> }

/** Way there, work, money, stars. */
function Steps({ at, j }: { at: number; j: Job }) {
  const t = useT()
  const list: [string, ReactNode][] = [[t('map'), <MapPin weight="fill" />], [t('work'), <TradePic trade={j.trade} size={42} />], [t('w_money'), <Draw name="cash" size={44} />], [t('w_stars'), <Star />]]
  return <ol className="w-steps" aria-label={t('w_steps')}>{list.map(([name, pic], i) => <li key={name} className={i < at ? 'past' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}><span role="img" aria-label={name}>{pic}</span></li>)}</ol>
}

export function JobDay({ id }: { id: string }) {
  const s = useBackend(); const t = useT(); const p = usePhone(); const [ask, setAsk] = useState(false); const now = nowOf(s)
  const j = s.jobs.find(x => x.id === id); const [given, setGiven] = useState(0); const wait = useRef(0)
  useEffect(() => () => clearTimeout(wait.current), [])
  const home = <Go onClick={() => p.tab('home')}>{t('ok')}</Go>
  if (!j || j.workerId !== 'akram' || !['booked', 'working', 'finished', 'paid'].includes(j.phase)) return <Moment title={t('offer_gone')} foot={home}><p>{t('offer_gone_sub')}</p></Moment>
  const c = s.customers[j.customer[0]]; const look = c?.look ?? 7; const name = t.pick(j.customer); const day = sameDay(j.at, now)

  if (j.moneyMissing) return <Moment title={t('w_worry')} foot={<><NgoCall /><button type="button" className="w-plain" onClick={() => p.back()}>{t('back')}</button></>}><p>{t('no_money_help')}</p></Moment>
  if (j.phase === 'paid') {
    if (!j.customerStars && !isSample(j.id)) return (
      <Stage className="w-job" pic={<div className="w-flat sun"><Face look={look} size={190} /></div>}>
        <Steps at={3} j={j} /><h1 className="w-ask">{t('how_was_customer', { c: name })}</h1>
        <div className="w-give" role="group" aria-label={t('w_stars')}>{[1, 2, 3, 4, 5].map(n => <button type="button" key={n} className={n <= given ? 'on' : ''} aria-label={t('star_n', { n })} onClick={() => { setGiven(n); clearTimeout(wait.current); wait.current = window.setTimeout(() => backend.rateCustomer(id, n), 700) }}><Star /></button>)}</div>
      </Stage>
    )
    return <div className="w-with party"><Lahore time="morning" /><Moment tone="sun" pic={<i className="w-bigtick"><Check /></i>} title={s.me.isNew ? t('w_paid', { rs: t.rs(j.price) }) : t('w_well_done', { w: t.pick(workerById('akram').name) })} foot={home}><p>{t('w_paid', { rs: t.rs(j.price) })}</p></Moment></div>
  }
  if (j.phase === 'finished') {
    const money = <div className="w-flat green"><Draw name="cash" size={160} /><strong>{t.rs(j.price)}</strong></div>
    if (j.pay === 'cash' && j.customerPaid) return <Stage className="w-job" pic={money} foot={<Answers onNo={() => backend.workerGotCash(id, false)} onYes={() => backend.workerGotCash(id, true)} />}><Steps at={2} j={j} /><h1 className="w-ask">{t('w_got')}</h1></Stage>
    return <Stage className="w-job" pic={money} foot={<Help />}><Steps at={2} j={j} /><h1 className="w-ask">{t('wait_money')}</h1><Waiting /></Stage>
  }
  if (j.phase === 'working') return (
    <Stage className="w-job" pic={<Scene trade={j.trade} photo={j.photo} />} foot={<><Go onClick={() => backend.workerFinished(id)}>{t('finished')}</Go><Help /></>}><Steps at={1} j={j} /><h1 className="w-ask">{t('ph_working')}<small>{t.hours(j.hours)}</small></h1></Stage>
  )
  return (
    <Stage className="w-job" pic={<RouteMap look={look} km={t('km', { n: j.km })} />} foot={<>
      {day && <Go onClick={() => backend.workerArrived(id)}>{t('arrived')}</Go>}
      <button type="button" className="w-plain" onClick={() => setAsk(true)}>{t('cant_go')}</button>
      {j.at > now + 15 * MIN && <button type="button" className="testlink" onClick={() => backend.demo.jump(id)}>{t('go_tomorrow')}</button>}
    </>}>
      <Steps at={0} j={j} />
      <div className="w-place">
        <button type="button" onClick={() => p.go('customer', j.customer[0])}><h1>{name}</h1><span dir="auto">{[j.place.detail, areaName(t, j.place)].filter(Boolean).join(', ')}</span></button>
        <p><TimePic slot={slotOf(j.at)} size={48} /><b>{day ? t('today') : dayName(t, j.at, now)}</b><b>{hourOnly(t, j.at)}</b></p>
      </div>
      <p className="w-sum"><Draw name="cash" size={44} /><strong>{t.rs(j.price)}</strong><small>{t.hours(j.hours)}</small></p>
      <div className="w-two"><a href={`tel:${CONFIG.otherPhone}`}><i><PhoneIcon weight="fill" /></i>{t('call')}</a><a target="_blank" rel="noreferrer" href={mapUrl(j.place)}><i><Plane /></i>{t('map')}</a></div>
      {ask && <CancelSheet onClose={() => setAsk(false)} onYes={() => { backend.workerCancel(id); p.tab('home') }} />}
    </Stage>
  )
}
const Help = () => { const t = useT(); return <a className="w-plain" href={`tel:${CONFIG.ngoPhone}`}>{t('w_help')}</a> }
