// The worker's own conditions, one question at a time. He taps a picture or says it; the agent keeps to them on every job.
import { useEffect, useRef, useState } from 'react'
import { backend } from '../backend/mock'
import { firstTerms, KMS, MAX_RATE, MIN_RATE, OWN_WORK, SLOT_HOURS, SLOTS } from '../backend/terms'
import type { Terms as Conditions } from '../backend/types'
import type { Key } from '../i18n'
import { useBackend, usePhone, useT } from '../phone'
import { AgentFace } from '../ui/art'
import { Draw, rideFor, TimePic, WorkPic } from '../ui/drawings'
import { ArrowLeft, Check, LockSimple, Microphone, Minus, Plus, X } from '../ui/icons'
import { Go, Hearing, Moment, TopBar, useEar, useVoice, Waiting } from '../ui/parts'

const ASK: Key[] = ['terms_far', 'terms_free', 'terms_rate', 'terms_also']
const STEP = 50
const flip = <X,>(list: X[], x: X) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x])
const Tick = () => <em className="w-tick"><Check /></em>

export function Terms() {
  const t = useT(); const p = usePhone(); const { me } = useBackend(); const say = useVoice()
  const [d, setD] = useState<Conditions>(() => me.terms ?? firstTerms(me.isNew)); const draft = useRef(d); draft.current = d
  const [q, setQ] = useState(0); const [busy, setBusy] = useState(false); const here = useRef(true)
  useEffect(() => () => { here.current = false }, [])
  useEffect(() => { say(t(q < 4 ? ASK[q] : 'terms_tip')) }, [q])
  const put = (x: Partial<Conditions>) => setD(o => ({ ...o, ...x }))
  const ear = useEar(async words => {
    const was = draft.current; setBusy(true)
    const x = await backend.hearTerms(words, was, q === 3 ? 'work' : undefined)
    if (!here.current) return
    setBusy(false)
    if (!x) { p.toast(t('terms_unclear')); return void say(t('terms_unclear')) }
    setD(x)
    say(t('got_it'), ...(x.maxKm === was.maxKm ? [] : [t('km_upto', { n: x.maxKm })]), ...(x.slots.join() === was.slots.join() ? [] : x.slots.map(k => t(k))), ...(x.minRate === was.minRate ? [] : [t('floor', { rs: t.rs(x.minRate) })]),
      ...x.also.filter(k => !was.also.includes(k)).map(k => t(`ow_${k}`)), ...x.own.filter(k => !was.own.includes(k)))
  })
  const next = () => {
    if (q === 1 && !d.slots.length) { p.toast(t('terms_when')); return void say(t('terms_when')) }
    if (q === 3) backend.setTerms(d)
    setQ(q + 1)
  }
  if (q > 3) return <Moment tone="sun" title={t('terms_tip')} foot={<Go onClick={() => p.tab('home')}>{t('ok')}</Go>} />
  const hour = (h: number) => h % 12 || 12
  return (
    <div className="screen w-terms">
      <TopBar onBack={() => (q ? setQ(q - 1) : p.back())}><span className="w-bar" role="img" aria-label={t('terms_step', { n: q + 1 })}>{ASK.map((k, i) => <i key={k} className={i <= q ? 'on' : ''} />)}</span></TopBar>
      <div className="w-question"><AgentFace side="worker" size={100} /><h1>{t(ASK[q])}</h1></div>
      <div className="w-sheet"><div className="w-in" key={q}>
        {q === 0 && <div className="w-tiles" role="group" aria-label={t('terms_far')}>{KMS.map(km => <button type="button" key={km} aria-pressed={d.maxKm === km} aria-label={`${t('km', { n: km })}, ${t(`on_${rideFor(km)}` as Key)}`} onClick={() => put({ maxKm: km })}><Draw name={rideFor(km)} /><strong>{t('km', { n: km })}</strong>{d.maxKm === km && <Tick />}</button>)}</div>}
        {q === 1 && <div className="w-rows" role="group" aria-label={t('terms_free')}>{SLOTS.map(x => <button type="button" key={x} aria-pressed={d.slots.includes(x)} onClick={() => put({ slots: SLOTS.filter(y => flip(d.slots, x).includes(y)) })}><TimePic slot={x} size={80} /><span><strong>{t(x)}</strong><small>{t('hours_from_to', { a: hour(SLOT_HOURS[x][0]), b: hour(SLOT_HOURS[x][1]) })}</small></span>{d.slots.includes(x) && <Tick />}</button>)}</div>}
        {q === 2 && <div className="w-rate"><Draw name="cash" size={124} />
          <div role="group" aria-label={t('terms_rate')}><button type="button" aria-label={t('less')} disabled={d.minRate <= MIN_RATE} onClick={() => put({ minRate: Math.max(MIN_RATE, d.minRate - STEP) })}><Minus /></button><output aria-live="polite">{t.rs(d.minRate)}</output><button type="button" aria-label={t('more')} disabled={d.minRate >= MAX_RATE} onClick={() => put({ minRate: Math.min(MAX_RATE, d.minRate + STEP) })}><Plus /></button></div>
          <p><LockSimple weight="fill" />{t('terms_private')}</p></div>}
        {q === 3 && <><div className="w-tiles" role="group" aria-label={t('terms_also')}>{OWN_WORK.filter(x => x !== me.trade).map(x => <button type="button" key={x} aria-pressed={d.also.includes(x)} onClick={() => put({ also: flip(d.also, x) })}><WorkPic work={x} size={84} /><strong>{t(`ow_${x}`)}</strong>{d.also.includes(x) && <Tick />}</button>)}</div>
          {d.own.length > 0 && <ul className="w-own">{d.own.map(x => <li key={x}><span dir="auto">{x}</span><button type="button" aria-label={`${t('remove')}: ${x}`} onClick={() => put({ own: d.own.filter(y => y !== x) })}><X /></button></li>)}</ul>}</>}
      </div>
        <footer className="w-foot w-row"><button type="button" className="w-mic" aria-label={t('say_terms')} onClick={ear.tap}>{busy ? <Waiting /> : <Microphone weight="fill" />}</button><button type="button" className="w-go" onClick={next}><span>{t(q === 3 ? 'save' : 'next')}</span>{q === 3 ? <Check /> : <ArrowLeft className="turn" />}</button></footer>
      </div>
      <Hearing ear={ear} title={t('w_speak')} />
    </div>
  )
}
