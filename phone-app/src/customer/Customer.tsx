import { ArrowLeft, Briefcase, CaretRight, User, MapPin, Camera, Check, Microphone, Moon, PencilSimple, HandPalm, Star, Timer, UserMinus, Wallet, Warning } from '../ui/icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ADDONS, backend, safetyFor, usualFor, workerById } from '../backend/mock'
import type { Job, Pay, Slot, Trade } from '../backend/types'
import { SLOTS } from '../backend/terms'
import { addDays, atHour, dayStart, hourOnly, MIN, nowOf, partOf, slotOf, whenName } from '../when'
import { AreaMap, areaName, nearest } from '../ui/AreaMap'
import { WhenPicker } from '../ui/WhenPicker'
import { CONFIG } from '../config'
import { emptyDraft, useBackend, usePhone, usePhoneState, useT } from '../phone'
import { AddonPic, AgentFace, Face, Scene, SlotPic } from '../ui/art'
import { Draw, TimePic } from '../ui/drawings'
import { Lahore } from '../ui/Lahore'
import { Btn, CancelSheet, Call, priceOf, Listen, News, Screen, Stars, statusLine, Stepper, toAnswer, tradeKey, WhenBit, whoKey, wname } from '../ui/kit'
import { HunarCard } from '../ui/HunarCard'
import { CustomerCard } from '../ui/CustomerCard'
import { AgentScreen, JobBargain, Nearby, Scouts } from '../ui/Agent'
import { useMic } from '../ui/speech'
import { Settings, TradeGrid, TRADES } from '../start/Start'

export function CustomerApp() {
  const { stack } = usePhoneState(); const t = useT()
  const r = stack[stack.length - 1]
  switch (r.name) {
    case 'photo': return <Photo />
    case 'reading': return <Reading />
    case 'check': return <CheckJob />
    case 'price': return <Price />
    case 'where': return <Where />
    case 'when': return <When />
    case 'stopped': return <Stopped />
    case 'job': return <JobScreen key={r.id} id={r.id!} />
    case 'card': return <Screen title={t('hunar_card')}><HunarCard id={r.id!} /></Screen>
    case 'news': return <AllNews />
    case 'scouts': return <ScoutList />
    case 'agent': return <AgentScreen listen={r.id === 'mic'} />
    case 'jobs': return <Jobs />
    case 'me': return <Me />
    default: return <Home />
  }
}

const OPEN: Job['phase'][] = ['talking', 'offer', 'booked', 'working', 'finished', 'none']
function AllNews() { const s = useBackend(); const t = useT(); return <Screen title={t('news')}><News items={s.customerFeed} /></Screen> }

function Home() {
  const s = useBackend(); const t = useT(); const p = usePhone()
  const open = s.jobs.filter(j => j.mine && OPEN.includes(j.phase)).reverse()
  const hunt = open.find(j => ['talking', 'offer', 'none'].includes(j.phase) && j.scouts.length) // the job the agent is finding someone for
  const start = (trade: Trade) => { const u = usualFor(trade); p.set({ draft: { ...emptyDraft(), trade, sample: trade, guess: u.guess, addons: u.addons, safety: u.safety } }); p.go('check') }
  const line = !open[0] ? t('cs_ready') : hunt?.phase === 'talking' ? (hunt.scouts.length === 1 ? t('talking_w1') : t('talking_w', { n: hunt.scouts.length })) : hunt?.phase === 'none' ? t('c_none') : hunt ? t('top_pick_is', { w: wname(t, hunt.workerId) }) : t('agent_watch_c')
  const live = open.filter(j => j !== hunt || j.phase !== 'talking')
  return (
    <div className="screen c-home">
      <Lahore time="evening" />
      <header className="w-hello"><button type="button" className="avatar" aria-label={t('me')} onClick={() => p.tab('me')}><Face look={4} size={58} /></button><strong>{t.pick(['Sana', 'Sana', 'ثنا'])}</strong><Listen /></header>
      <main className="c-main">
        <h1>{t('what_need')}</h1>
        <button type="button" className="c-snap" onClick={() => { p.set({ draft: emptyDraft() }); p.go('photo') }}><i><Camera weight="fill" /></i><strong>{t('take_photo')}</strong></button>
        <TradeGrid onPick={start} />
        {live.map(j => (
          <button type="button" key={j.id} className={`c-live ${toAnswer(j) ? 'ask' : ''}`} onClick={() => p.go('job', j.id)}>
            {j.phase === 'none' ? <AgentFace side="customer" size={58} mood="rest" /> : <Face look={workerById(j.workerId).look} size={58} />}<span><small>{t(tradeKey(j.trade))}</small><strong>{statusLine(j, t, nowOf(s))}</strong></span><i className="w-next"><ArrowLeft className="turn" /></i>
          </button>
        ))}
        <button type="button" className="w-agent" onClick={() => p.go('scouts')}>
          <AgentFace side="customer" size={58} mood={open.some(toAnswer) ? 'happy' : 'awake'} /><span><strong>{line}</strong><small>{t(hunt ? 'my_agent' : 'cs_near')}</small></span>{hunt?.phase === 'talking' ? <i className="dots big"><b /><b /><b /></i> : <CaretRight className="flip" />}
        </button>
      </main>
      <nav className="w-nav">
        <button type="button" onClick={() => p.tab('jobs')}><i className="sun"><Briefcase weight="fill" /></i>{t('work')}{open.length > 0 && <em>{open.length}</em>}</button>
        <button type="button" className="mid" onClick={() => p.go('agent', 'mic')}><i><Microphone weight="fill" /></i>{t('speak')}</button>
        <button type="button" onClick={() => p.tab('me')}><i className="clay"><User weight="fill" /></i>{t('me')}</button>
      </nav>
    </div>
  )
}

/** Who the agent is weighing up for a job, or, before there is a job, good workers close by. */
function ScoutList() {
  const s = useBackend(); const t = useT(); const p = usePhone()
  const hunt = s.jobs.filter(j => j.mine && ['talking', 'offer', 'none'].includes(j.phase) && j.scouts.length).pop()
  return (
    <Screen title={t(hunt ? 'agent_working' : 'cs_near')} className="c-scouts" foot={<Btn kind="soft" onClick={() => p.back()}>{t('ok')}</Btn>}>
      {hunt ? <Scouts j={hunt} /> : <Nearby list={s.nearby} />}
      <Btn icon={<Microphone weight="fill" />} kind="soft" onClick={() => p.go('agent', 'mic')}>{t('talk_agent')}</Btn>
    </Screen>
  )
}

/** The four steps of a new job: what, how much, where, when. */
function Steps4({ at }: { at: number }) { return <div className="w-bar c-bar" aria-hidden="true">{[0, 1, 2, 3].map(i => <i key={i} className={i <= at ? 'on' : ''} />)}</div> }

function Photo() {
  const t = useT(); const p = usePhone(); const file = useRef<HTMLInputElement>(null); const [bad, setBad] = useState(false)
  const use = (photo: string | undefined, sample?: Trade) => { p.draft({ photo, sample, budget: null }); p.replace('reading') }
  return (
    <Screen title={t('choose_photo')}>
      <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={e => {
        const f = e.target.files?.[0]; e.target.value = ''
        if (!f) return
        const url = URL.createObjectURL(f); const im = new Image()
        im.onload = () => use(url); im.onerror = () => { URL.revokeObjectURL(url); setBad(true) }; im.src = url
      }} />
      <button type="button" className="camera" onClick={() => { setBad(false); file.current?.click() }}><span className="lens"><Camera weight="fill" /></span><strong>{t('open_camera')}</strong></button>
      {bad && <p className="err box" role="alert"><Warning weight="fill" />{t('photo_bad')}</p>}
      <h2>{t('sample_photos')}</h2>
      <div className="samples">{TRADES.map(x => <button type="button" key={x} aria-label={t(tradeKey(x))} onClick={() => use(undefined, x)}><Scene trade={x} /></button>)}</div>
    </Screen>
  )
}

function Reading() {
  const t = useT(); const p = usePhone(); const { draft } = usePhoneState(); const { online } = useBackend(); const [unsure, setUnsure] = useState(false)
  useEffect(() => {
    if (!online) return
    let on = true
    backend.readPhoto({ sample: draft.sample, url: draft.photo ?? '' }).then(r => {
      if (!on) return
      if (!r.trade) return setUnsure(true)
      p.draft({ trade: r.trade, guess: r.guess, addons: r.addons, safety: r.safety }); p.replace('check')
    })
    return () => { on = false }
  }, [online])
  return (
    <Screen title={unsure ? t('photo_unsure') : t('reading')}>
      <div className={`scanbox ${unsure ? '' : 'scanning'}`}><Scene trade={draft.sample ?? 'paint'} photo={draft.photo} /></div>
      {!online ? <p className="err box" role="alert">{t('offline_try')}</p> : unsure
        ? <><p className="center">{t('photo_unsure_sub')}</p><TradeGrid onPick={trade => { const u = usualFor(trade); p.draft({ trade, guess: u.guess, addons: u.addons, safety: u.safety }); p.replace('check') }} /></>
        : <div className="big-msg"><AgentFace side="customer" size={84} /><i className="dots big"><b /><b /><b /></i></div>}
    </Screen>
  )
}

function CheckJob() {
  const t = useT(); const p = usePhone(); const { draft: d } = usePhoneState(); const [pickT, setPick] = useState(false)
  const safety = safetyFor(d.trade, d.addons)
  return (
    <Screen title={t('is_right')} action={<Steps4 at={0} />} className="c-step"
      foot={<Btn onClick={() => { p.draft({ budget: null }); p.go('price') }}>{t('next')}</Btn>}>
      <Scene trade={d.sample ?? d.trade} photo={d.photo} />
      <div className="needrow"><h2>{t('need_a', { w: t(whoKey(d.trade)) })}</h2><button type="button" className="change" onClick={() => setPick(!pickT)} aria-expanded={pickT}><PencilSimple weight="bold" />{t('change')}</button></div>
      {pickT && <TradeGrid value={d.trade} onPick={trade => { const u = usualFor(trade); p.draft({ trade, sample: d.photo ? d.sample : trade, guess: u.guess, addons: u.addons }); setPick(false) }} />}
      <h3>{t('extras')}</h3>
      <div className="addons">{ADDONS.map(a => <button type="button" key={a} aria-pressed={d.addons.includes(a)} onClick={() => p.draft({ addons: d.addons.includes(a) ? d.addons.filter(x => x !== a) : [...d.addons, a] })}><AddonPic a={a} size={28} /><span>{t(`a_${a}`)}</span>{d.addons.includes(a) && <Check weight="bold" />}</button>)}</div>
      {!!safety.length && <section className="careful"><h3><Warning weight="fill" />{t('careful')}</h3><ul>{safety.map(x => <li key={x}><AddonPic a={x} size={26} />{t(`s_${x}`)}</li>)}</ul></section>}
    </Screen>
  )
}

function Price() {
  const t = useT(); const p = usePhone(); const { draft: d } = usePhoneState()
  const q = useMemo(() => backend.quote(d.trade, d.addons), [d.trade, d.addons])
  const start = Math.ceil((q.total * 1.1) / 20) * 20
  const budget = d.budget ?? start
  const low = budget < q.total; const [why, setWhy] = useState(false)
  const told = useRef(0)
  // Tell the Referee once the customer stops tapping.
  useEffect(() => { if (!low || told.current === budget) return; const x = setTimeout(() => { told.current = budget; backend.reportLowOffer(budget, q.total) }, 1200); return () => clearTimeout(x) }, [budget, low])
  const warn = useRef<HTMLDivElement>(null)
  useEffect(() => { if (low) warn.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }) }, [low])
  const label = (k: string, amt: number, i: number) => <li key={k}><span>{k === 'base' ? t('p_base') : k === 'skill' ? t('p_skill') : t(`a_${k as 'ladder'}`)}</span><b>{i ? '+ ' : ''}{t.rs(amt)}</b></li>
  return (
    <Screen title={t('fair_price')} action={<Steps4 at={1} />} className="c-step"
      foot={low ? <Btn onClick={() => p.draft({ budget: q.total })}>{t('use_fair', { rs: t.rate(q.total) })}</Btn> : <Btn onClick={() => { p.draft({ budget }); p.go('where') }}>{t('next')}</Btn>}>
      <div className="c-fair"><Draw name="cash" size={84} /><strong>{t.rate(q.total)}</strong><button type="button" className="c-why" aria-expanded={why} onClick={() => setWhy(!why)}>{t('why')}<CaretRight /></button>
        {why && <ul>{q.lines.map((l, i) => label(l.kind, l.amount, i))}</ul>}</div>
      <h2 className="center">{t('cs_most')}</h2>
      <Stepper label={t('most_pay')} value={budget} min={20} max={10000} step={20} onChange={b => p.draft({ budget: b })} show={t.rs(budget)} />
      {low ? <div className="refuse" role="alert" ref={warn}><HandPalm weight="fill" /><p><strong>{t('below_min')}</strong>{t('below_min_sub', { rs: t.rate(q.total) })}</p></div>
        : <p className="center lead">{t('total_later')}</p>}
    </Screen>
  )
}

/** The last address is already filled in, so a returning customer only taps Next. */
function Where() {
  const t = useT(); const p = usePhone(); const { draft: { place } } = usePhoneState(); const [busy, setBusy] = useState(false); const [need, setNeed] = useState(false)
  const put = (x: Partial<typeof place>) => { setNeed(false); p.draft({ place: { ...p.get().draft.place, ...x } }) }
  const mic = useMic(t.lang, detail => put({ detail }))
  const here = () => {
    const fail = () => { setBusy(false); p.toast(t('no_place')) }
    if (!navigator.geolocation) return fail()
    setBusy(true)
    navigator.geolocation.getCurrentPosition(({ coords: { latitude: lat, longitude: lng } }) => { setBusy(false); put({ lat, lng, area: nearest(lat, lng), detail: '' }) }, fail, { enableHighAccuracy: true, timeout: 8000 })
  }
  const pinned = place.lat !== undefined
  const next = () => { if (!pinned && !place.detail.trim()) return setNeed(true); p.go('when') }
  return (
    <Screen title={t('where')} action={<Steps4 at={2} />} className="c-step" foot={<Btn onClick={next}>{t('next')}</Btn>}>
      <Btn kind="yellow" className={pinned ? 'pinned' : ''} busy={busy} icon={pinned ? <Check weight="bold" /> : <MapPin weight="fill" />} onClick={here}>{t(busy ? 'finding' : pinned ? 'found_here' : 'use_here')}</Btn>
      <section className="areabox"><h2>{pinned && !place.area ? areaName(t, place) : t('choose_area')}</h2><AreaMap value={place.area} onPick={area => put({ area, lat: undefined, lng: undefined, ...(area === place.area ? {} : { detail: '' }) })} /></section>
      <div className="note house"><label htmlFor={`house-${p.role}`}><h2>{t('house')}</h2></label>
        <div className="housein"><input id={`house-${p.role}`} dir="auto" maxLength={120} value={place.detail} placeholder={t('house_ph')} aria-invalid={need} onChange={e => put({ detail: e.target.value })} />{mic.can && !mic.failed && <button type="button" className={`mic ${mic.on ? 'on' : ''}`} aria-label={t('speak')} onClick={() => { if (!mic.on) mic.start() }}><Microphone weight="fill" /></button>}</div>
        {need ? <p className="err" role="alert">{t('house_need')}</p> : <p className="under2">{t('only_worker')}</p>}</div>
    </Screen>
  )
}

/** The hour each part of the day stands for. */
const HOUR: Record<Slot, number> = { morning: 9, noon: 14, evening: 17 }

function When() {
  const t = useT(); const p = usePhone(); const { draft: d } = usePhoneState(); const s = useBackend(); const { online } = s; const [busy, setBusy] = useState(false)
  const mic = useMic(t.lang, words => p.draft({ note: words }))
  const now = nowOf(s); const gone = d.at < now - MIN
  const day = dayStart(d.at); const days = [0, 1, 2].map(n => addDays(dayStart(now), n)); const plain = days.includes(day) && Object.values(HOUR).some(h => d.at === atHour(day, h))
  const [full, setFull] = useState(!plain); const [note, setNote] = useState(!!d.note)
  const past = (x: number, slot: Slot) => atHour(x, HOUR[slot]) < now
  /** Keeps the part of the day where it can, or takes the next one that has not passed. */
  const pickDay = (x: number) => { const mine = slotOf(d.at); const slot = past(x, mine) ? SLOTS.find(k => !past(x, k)) : mine; if (slot) p.draft({ at: atHour(x, HOUR[slot]) }) }
  const send = async () => {
    if (d.at < nowOf(backend.get()) - MIN) return p.toast(t('time_gone'))
    if (!online) return p.toast(t('offline_try'))
    setBusy(true)
    const r = await backend.sendAgent({ trade: d.trade, guess: d.guess, addons: d.addons, at: d.at, place: d.place, budget: d.budget ?? 0, note: d.note, photo: d.photo })
    setBusy(false)
    if (r.ok) { p.set({ stack: [{ name: 'home' }, { name: 'job', id: r.jobId }], draft: emptyDraft() }); return }
    if (r.by === 'guardian') { p.draft({ stopped: r.reasons }); p.go('stopped') } else p.set({ stack: [{ name: 'home' }, { name: 'price' }] })
  }
  return (
    <Screen title={t('when')} action={<Steps4 at={3} />} className="c-step" foot={<Btn busy={busy} onClick={send}>{t(busy ? 'checking' : 'send_agent')}</Btn>}>
      <div className={`picked ${gone ? 'gone' : ''}`} role="status"><SlotPic slot={partOf(d.at)} size={44} /><p><strong>{whenName(t, d.at, now)}</strong>{gone && t('time_gone')}</p></div>
      {full ? <WhenPicker value={d.at} now={now} onChange={at => p.draft({ at })} /> : <>
        <div className="c-days" role="group" aria-label={t('when')}>{days.map((x, i) => <button type="button" key={x} aria-pressed={x === day} disabled={SLOTS.every(k => past(x, k))} onClick={() => pickDay(x)}>{t(i === 0 ? 'today' : i === 1 ? 'tomorrow' : 'cs_after')}</button>)}</div>
        <div className="c-slots" role="group" aria-label={t('what_time')}>{SLOTS.map(k => <button type="button" key={k} aria-pressed={slotOf(d.at) === k} disabled={past(day, k)} onClick={() => p.draft({ at: atHour(day, HOUR[k]) })}><TimePic slot={k} size={66} /><strong>{t(k)}</strong><small>{hourOnly(t, atHour(day, HOUR[k]))}</small></button>)}</div>
      </>}
      {!full && <Btn kind="soft" onClick={() => setFull(true)}>{t('cs_other')}</Btn>}
      {!note ? <Btn kind="quiet" icon={<PencilSimple weight="bold" />} onClick={() => setNote(true)}>{t('note')}</Btn> : <>
        <label className="note"><h2>{t('note')}</h2><textarea id={`note-${p.role}`} rows={2} maxLength={240} dir="auto" value={d.note} placeholder={t('note_ph')} onChange={e => p.draft({ note: e.target.value })} /></label>
        {mic.can && !mic.failed && <Btn kind="soft" className={mic.on ? 'live' : ''} icon={<Microphone weight="fill" />} onClick={() => { if (!mic.on) mic.start() }}>{t('speak')}</Btn>}
      </>}
    </Screen>
  )
}

function Stopped() {
  const t = useT(); const p = usePhone(); const { draft: d } = usePhoneState()
  const icon = { alone: <UserMinus weight="fill" />, night: <Moon weight="fill" />, later: <Timer weight="fill" /> }
  return (
    <Screen title="" className="stopped"
      foot={<><Btn onClick={() => { p.draft({ note: '', stopped: [] }); p.back() }}>{t('fix_it')}</Btn><Btn kind="quiet" onClick={() => p.back()}>{t('edit_self')}</Btn></>}>
      <div className="stopsign"><HandPalm weight="fill" /></div>
      <h1>{t('stopped')}</h1><p className="center">{t('stopped_sub')}</p>
      <ul className="reasons">{d.stopped.map(r => <li key={r}>{icon[r]}<b>{t(`g_${r}`)}</b></li>)}</ul>
      <p className="center fixsub">{t('fix_it')}: {t('fix_sub')}</p>
    </Screen>
  )
}

function JobScreen({ id }: { id: string }) {
  const s = useBackend(); const t = useT(); const p = usePhone(); const [ask, setAsk] = useState(false); const [pay, setPay] = useState<Pay>(s.jobs.find(x => x.id === id)?.pay ?? 'cash'); const [paying, setPaying] = useState(false)
  const j = s.jobs.find(x => x.id === id)
  if (!j) return <Screen title={t('work')}><p className="empty">{t('no_jobs')}</p></Screen>
  const w = j.workerId ? wname(t, j.workerId) : ''
  const wk = j.workerId ? workerById(j.workerId) : null
  const cancel = ask && <CancelSheet onClose={() => setAsk(false)} onYes={() => { backend.customerCancel(id); p.tab('home') }} />
  const leave = () => p.tab('home')
  const others = j.scouts.filter(x => x.workerId !== j.workerId)

  if (j.phase === 'talking') return (
    <Screen title={t('agent_working')} onBack={leave} foot={<Btn kind="soft" onClick={leave}>{t('ok')}</Btn>}>
      <JobBargain j={j} side="customer" />{j.scouts.length > 1 && <Scouts j={j} />}<p className="center lead">{t('can_close')}</p><Btn kind="quiet" onClick={() => setAsk(true)}>{t('cancel_job')}</Btn>{cancel}
    </Screen>
  )
  if (j.phase === 'none') return (
    <Screen title={t('c_none')} onBack={leave}
      foot={<Btn onClick={() => { backend.customerCancel(id); p.set({ draft: { ...emptyDraft(), trade: j.trade, sample: j.trade, guess: j.guess, addons: j.addons, budget: j.budget, at: j.at, place: j.place, photo: j.photo }, stack: [{ name: 'home' }, { name: 'when' }] }) }}>{t('change_time')}</Btn>}>
      <div className="big-msg"><AgentFace side="customer" size={88} mood="rest" /><p>{t('c_none_sub')}</p></div><Btn kind="quiet" onClick={() => setAsk(true)}>{t('cancel_job')}</Btn>{cancel}
    </Screen>
  )
  if (j.phase === 'cancelled') return <Screen title={t(tradeKey(j.trade))} onBack={leave} foot={<Btn onClick={leave}>{t('ok')}</Btn>}><div className="big-msg"><AgentFace side="customer" size={88} mood="rest" /><h2>{t('c_cancelled')}</h2></div></Screen>

  const card = wk && (
    <button type="button" className="minicard" onClick={() => p.go('card', wk.id)}><Face look={wk.look} size={56} /><span><b>{w}</b><small>{t(whoKey(j.trade))}</small><span className="mc-stats"><Star weight="fill" />{wk.rating}<i />{wk.id === 'akram' ? s.me.jobsDone : wk.jobsDone} {t('jobs_done')}</span></span><em>{t('see_card')}</em></button>
  )
  if (toAnswer(j)) return (
    <Screen title={t('cs_best')} onBack={leave} className="c-choose"
      foot={<><Btn icon={<Check weight="bold" />} onClick={() => backend.customerAnswer(id, true, pay)}>{t('cs_call', { w })}</Btn><Btn kind="quiet" onClick={() => backend.customerAnswer(id, false)}>{t('someone_else')}</Btn></>}>
      <button type="button" className="c-pick top" aria-label={`${w}. ${t('see_card')}`} onClick={() => p.go('card', wk!.id)}><Face look={wk!.look} size={76} /><span><strong>{w}</strong><small><Star weight="fill" />{wk!.rating}, {t('km', { n: j.km })}</small></span><b>{t.rs(j.price)}</b></button>
      <p className="c-set"><TimePic slot={slotOf(j.at)} size={56} /><span><strong>{whenName(t, j.at, nowOf(s))}</strong>{t.hours(j.hours)} × {t.rs(j.rate)}</span></p>
      {others.length > 0 && <section className="c-others"><h2>{t('cs_others')}</h2><div>{others.map(x => { const o = workerById(x.workerId); return (
        <button type="button" key={x.workerId} aria-label={`${wname(t, x.workerId)}. ${t('see_card')}`} onClick={() => p.go('card', x.workerId)}><Face look={o.look} size={42} /><span><strong>{wname(t, x.workerId)}</strong><small><Star weight="fill" />{o.rating}, {t('km', { n: o.km })}</small></span><b>{x.no ? t(`sc_${x.no}`) : x.rate ? t.rate(x.rate) : ''}</b></button>
      ) })}</div></section>}
      <section><h2>{t('how_pay')}</h2><PayPick value={pay} onPick={setPay} /></section>
    </Screen>
  )
  if (j.phase === 'offer') return (
    <Screen title={t('c_wait_hours', { w })} onBack={leave} foot={<Btn kind="soft" onClick={leave}>{t('ok')}</Btn>}>
      <div className="big-msg"><Face look={wk!.look} size={96} /><h2>{t.rate(j.rate)}</h2><p>{t('c_wait_hours_sub')}</p><i className="dots big"><b /><b /><b /></i></div>
      {j.scouts.length > 1 && <section className="bestlist"><h2>{t('best_of_w', { n: j.scouts.length })}</h2><Scouts j={j} /></section>}
    </Screen>
  )
  if (j.phase === 'finished' && !j.customerPaid) {
    const doPay = async () => { if (!s.online && pay !== 'cash') return p.toast(t('offline_try')); setPaying(true); await backend.customerPay(id, pay); setPaying(false) }
    return (
      <Screen title={t('finished')} onBack={leave} foot={<Btn kind="yes" busy={paying} onClick={doPay}>{paying && pay !== 'cash' ? t('paying') : pay === 'cash' ? t('i_paid') : t('pay_with', { p: t(pay) })}</Btn>}>
        <div className="big-msg"><Face look={wk!.look} size={88} /><strong className="amount">{t.rs(j.price)}</strong><p>{t('pay_cash', { rs: t.rs(j.price), w })}</p></div>
        {!j.moneyMissing && !paying && <><h2>{t('how_pay')}</h2><PayPick value={pay} onPick={setPay} /></>}
        {j.moneyMissing && <div className="refuse" role="alert"><Warning weight="fill" /><p><strong>{t('not_got', { w })}</strong></p></div>}
        {j.moneyMissing && <Call to={CONFIG.ngoPhone} label={t('call_ngo')} />}
      </Screen>
    )
  }
  if (j.phase === 'paid') return <Review j={j} w={w} />

  const steps: Job['phase'][] = ['booked', 'working', 'finished', 'paid']; const at = steps.indexOf(j.phase)
  return (
    <Screen title={statusLine(j, t, nowOf(s))} onBack={leave}>
      <ol className="track">{steps.map((x, i) => <li key={x} className={i < at ? 'past' : i === at ? 'now' : ''}><i>{i <= at && <Check weight="bold" />}</i><span>{t(x === 'paid' ? 'c_paid' : `ph_${x as 'booked' | 'working' | 'finished'}`)}</span></li>)}</ol>
      {card}
      <div className="payline agreed"><div><h2>{t(j.pay)} · {t.hours(j.hours)}</h2><strong>{t.rs(j.price)}</strong></div><WhenBit at={j.at} /></div>
      <Call to={CONFIG.otherPhone} label={t('call')} />
      {j.phase === 'booked' && <Btn kind="quiet" onClick={() => setAsk(true)}>{t('cancel_job')}</Btn>}
      {j.phase === 'booked' && j.at > nowOf(s) + 15 * MIN && <button type="button" className="testlink" onClick={() => backend.demo.jump(id)}>{t('go_tomorrow')}</button>}
      {cancel}
    </Screen>
  )
}

const ONLINE: Pay[] = ['easypaisa', 'jazzcash']
/** Cash needs nothing more. Online asks which app. */
function PayPick({ value, onPick }: { value: Pay; onPick: (p: Pay) => void }) {
  const t = useT(); const online = value !== 'cash'
  return (
    <div className="paypick">
      <div className="pays">
        <button type="button" aria-pressed={!online} onClick={() => onPick('cash')}><CashPic /><span>{t('cash')}</span></button>
        <button type="button" aria-pressed={online} onClick={() => { if (!online) onPick('easypaisa') }}><OnlinePic /><span>{t('online')}</span></button>
      </div>
      {online && <div className="payapp"><h3>{t('which_app')}</h3><div className="pays">{ONLINE.map(x => <button type="button" key={x} aria-pressed={value === x} onClick={() => onPick(x)}><Wallet weight="fill" className={`wal ${x}`} /><span>{t(x)}</span></button>)}</div></div>}
    </div>
  )
}
function OnlinePic() {
  return <svg viewBox="0 0 56 36" width="56" height="36" aria-hidden="true"><rect x="18" y="1" width="20" height="34" rx="4" fill="#2B1610" /><rect x="20" y="5" width="16" height="24" rx="1.5" fill="#fff" /><circle cx="28" cy="17" r="6" fill="#17804A" /><path d="m25.4 17 2 2 3.4-3.8" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function CashPic() {
  return <svg viewBox="0 0 56 36" width="56" height="36" aria-hidden="true"><rect width="56" height="36" rx="5" fill="#17804A" /><rect x="4" y="4" width="48" height="28" rx="3" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2" /><circle cx="28" cy="18" r="8" fill="#fff" fillOpacity=".9" /><path d="M10 18h5M41 18h5" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></svg>
}

function Review({ j, w }: { j: Job; w: string }) {
  const t = useT(); const p = usePhone(); const look = workerById(j.workerId).look
  if (!j.stars) return <Screen title={t('how_was')} onBack={() => p.tab('home')}><div className="big-msg"><Face look={look} size={96} /><h2>{w}</h2><Stars n={0} onPick={n => backend.review(j.id, n)} /></div></Screen>
  if (j.repeat === null) return (
    <Screen title={t('again_q', { w })} onBack={() => p.tab('home')}><div className="big-msg"><Face look={look} size={96} /><Stars n={j.stars} /><p>{t('thanks')}</p></div>
      <div className="stack"><Btn onClick={() => backend.repeat(j.id, 'week')}>{t('every_week')}</Btn><Btn kind="yellow" onClick={() => backend.repeat(j.id, 'month')}>{t('every_month')}</Btn><Btn kind="quiet" onClick={() => backend.repeat(j.id, 'no')}>{t('not_now')}</Btn></div></Screen>
  )
  return <Screen title={t('c_paid')} onBack={() => p.tab('home')} foot={<Btn onClick={() => p.tab('home')}>{t('ok')}</Btn>}><div className="big-msg"><Face look={look} size={96} /><Stars n={j.stars} /><h2>{t('thanks')}</h2>{j.repeat !== 'no' && <p>{t('repeat_set', { w })} · {t(j.repeat === 'week' ? 'every_week' : 'every_month')}</p>}</div></Screen>
}

function Jobs() {
  const s = useBackend(); const t = useT(); const p = usePhone(); const mine = s.jobs.filter(j => j.mine).reverse()
  return (
    <Screen title={t('work')}>
      {!mine.length ? <div className="big-msg"><AgentFace side="customer" size={88} mood="rest" /><h2>{t('no_jobs')}</h2><Btn icon={<Camera weight="fill" />} onClick={() => p.go('photo')}>{t('take_photo')}</Btn></div>
        : <ul className="joblist">{mine.map(j => <li key={j.id}><button type="button" onClick={() => p.go('job', j.id)}><Scene trade={j.trade} photo={j.photo} /><span className="jl-text"><small>{whenName(t, j.at, nowOf(s))}</small><b>{t(tradeKey(j.trade))}</b><small>{statusLine(j, t, nowOf(s))}</small></span><span className="jl-end"><strong>{priceOf(t, j)}</strong></span></button></li>)}</ul>}
    </Screen>
  )
}

function Me() {
  const t = useT(); const p = usePhone(); const n = useBackend().customerFeed.length
  return <Screen title={t('me')}><CustomerCard name="Sana" own />{n > 0 && <Btn kind="yellow" onClick={() => p.go('news')}>{t('news')}</Btn>}<Settings /></Screen>
}
