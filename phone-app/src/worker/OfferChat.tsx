// A new job, handled by the worker's agent in its chat: it tells the job, asks for the hours, and the worker only confirms.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { backend } from '../backend/mock'
import type { Job } from '../backend/types'
import { useBackend, usePhone, useT } from '../phone'
import { AgentFace, Scene } from '../ui/art'
import { replyLine, WhyThis } from '../ui/Agent'
import { areaName } from '../ui/AreaMap'
import { Check, Clock, MapPin, Microphone, SpeakerHigh, Stop, X } from '../ui/icons'
import { Btn, Screen, Stepper, tradeKey, YesNo } from '../ui/kit'
import { hush, speak, useMic, useSpeaking } from '../ui/speech'
import { nowOf, whenName } from '../when'
import { answerIn, MAX_HOURS } from './hear'

interface Msg { me?: string; bot?: string }

export function OfferChat({ j, asker }: { j: Job; asker: ReactNode }) {
  const t = useT(); const p = usePhone(); const s = useBackend(); const c = s.customers[j.customer[0]]
  const [hours, setHours] = useState(j.guess)
  const [step, setStep] = useState<'hours' | 'confirm'>('hours')
  const [msgs, setMsgs] = useState<Msg[]>(j.workerYes ? [] : [{ bot: t('ask_hours') }])
  const [busy, setBusy] = useState(false)
  const [key] = useState(() => Symbol()); const talking = useSpeaking(key)
  const end = useRef<HTMLDivElement>(null)
  const say = (...lines: string[]) => speak(lines.map(text => ({ text })), t.lang, key)
  const add = (...m: Msg[]) => setMsgs(x => [...x, ...m])

  const why = j.why?.yes ?? []
  const details = [
    t(tradeKey(j.trade)), t.rate(j.rate), ...(why.includes('pay') ? [t('yes_pay')] : []),
    whenName(t, j.at, nowOf(s)), areaName(t, j.place), t('km_away', { n: j.km }),
    t.pick(j.customer), ...(c?.rating ? [`${c.rating} ${t('stars')}`] : []), ...(c?.paysOnTime ? [t('pays_on_time')] : []),
  ]
  const sumUp = (h: number) => t('sum_up', { h: t.hours(h), rs: t.rs(h * j.rate) })
  useEffect(() => { hush(); say(...(j.workerYes ? [t('asking_customer')] : [...details, t('ask_hours')])); return () => hush(key) }, [])
  useEffect(() => { if (msgs.length > 1 || j.workerYes) end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, busy, j.workerYes])

  const pickHours = (h: number) => { setHours(h); setStep('confirm'); add({ me: t.hours(h) }, { bot: sumUp(h) }); say(sumUp(h)) }
  const yes = () => { add({ me: t('accept') }); say(t('asking_customer')); backend.workerAnswer(j.id, true, hours) }
  const no = () => { p.tab('home'); p.toast(t('refused_say')); speak([{ text: t('refused_say') }], t.lang, Symbol()); backend.workerAnswer(j.id, false) }
  const heard = async (words: string) => {
    const a = answerIn(words, t.lang)
    if (typeof a === 'number') return pickHours(a)
    if (a === 'no') return no()
    if (a === 'yes') return step === 'hours' ? pickHours(hours) : yes()
    add({ me: words }); setBusy(true) // any other question goes to the agent
    const r = replyLine(await backend.askAgent('worker', words), t, backend.get())
    setBusy(false); add({ bot: r }); say(r)
  }
  const mic = useMic(t.lang, heard)
  const tapMic = () => { hush(); if (mic.on) mic.stop(); else if (!mic.start()) p.toast(t('no_mic_btn')) }
  useEffect(() => { if (mic.failed) p.toast(t('no_mic_btn')) }, [mic.failed])
  const replay = () => { if (talking) hush(key); else if (!say(...details, step === 'hours' ? t('ask_hours') : sumUp(hours))) p.toast(t('no_voice')) }

  return (
    <div className="screen agentscreen offerchat">
      <Screen title={t('my_agent')} reader={false} foot={j.workerYes ? <Btn kind="soft" onClick={() => p.tab('home')}>{t('ok')}</Btn> : <>
        <button type="button" className={`talkmic ${mic.on ? 'on' : ''}`} onClick={tapMic}><Microphone weight="fill" />{t(mic.on ? 'listening' : 'answer_by_voice')}</button>
        {step === 'hours' ? <>
          <Stepper label={t('ask_hours')} value={hours} min={1} max={MAX_HOURS} step={1} onChange={setHours} show={t.hours(hours)} />
          <div className="yesno first"><button type="button" className="no" onClick={no}><X weight="bold" /><span>{t('refuse')}</span></button><button type="button" className="okhours" onClick={() => pickHours(hours)}><Check weight="bold" /><span>{t('ok')}</span></button></div>
        </> : <YesNo big yes={t('accept')} no={t('refuse')} onYes={yes} onNo={no} />}
      </>}>
        <section className="jobmsg">
          <div className="jm-pic"><Scene trade={j.trade} photo={j.photo} /><button type="button" className={`jm-say ${talking ? 'on' : ''}`} onClick={replay} aria-label={t(talking ? 'stop' : 'listen')}>{talking ? <Stop weight="fill" /> : <SpeakerHigh weight="fill" />}</button></div>
          <div className="jm-text"><p>{t(tradeKey(j.trade))}</p><strong>{t.rate(j.rate)}</strong>
            <p><Clock weight="fill" />{whenName(t, j.at, nowOf(s))}</p><p><MapPin weight="fill" />{areaName(t, j.place)} · {t('km_away', { n: j.km })}</p></div>
          {asker}
        </section>
        {j.why && <WhyThis why={j.why} km={j.km} />}
        {msgs.map((m, i) => m.me ? <p key={i} className="msg me" dir="auto">{m.me}</p> : <Bot key={i}><p>{m.bot}</p></Bot>)}
        {j.workerYes && <Bot><p>{t('asking_customer')}</p><i className="dots"><b /><b /><b /></i></Bot>}
        {busy && <Bot><i className="dots"><b /><b /><b /></i></Bot>}
        <div ref={end} />
      </Screen>
    </div>
  )
}

function Bot({ children }: { children: ReactNode }) { return <div className="botline"><AgentFace side="worker" size={36} mood="happy" /><div className="msg bot">{children}</div></div> }
