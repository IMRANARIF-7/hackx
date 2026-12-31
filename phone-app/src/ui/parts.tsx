// The few pieces the simple screens are made of: a picture on top, a white sheet below, and one big answer.
import { useEffect, useState, type ReactNode } from 'react'
import type { Key } from '../i18n'
import { usePhone, useT } from '../phone'
import { AgentFace, Face } from './art'
import { ArrowLeft, Check, Microphone, X } from './icons'
import { Listen } from './kit'
import { hush, speak, useMic } from './speech'
import '../simple.css'

/** Back on one side, read aloud on the other. Always in the same place. */
export function TopBar({ onBack, children }: { onBack?: () => void; children?: ReactNode }) {
  const p = usePhone(); const t = useT()
  return <header className="w-top"><button type="button" className="round" aria-label={t('back')} onClick={onBack ?? (() => p.back())}><ArrowLeft className="flip" /></button>{children}<Listen /></header>
}
/** A picture that takes the room that is left, and a sheet with the words. */
export function Stage({ pic, children, foot, onBack, className = '' }: { pic: ReactNode; children?: ReactNode; foot?: ReactNode; onBack?: () => void; className?: string }) {
  return (
    <div className={`screen w-stage ${className}`}>
      <TopBar onBack={onBack} />
      <div className="w-pic">{pic}</div>
      <div className="w-sheet"><div className="w-in">{children}</div>{foot && <footer className="w-foot">{foot}</footer>}</div>
    </div>
  )
}
/** One message in the middle of the screen, with one button. */
export function Moment({ tone = 'agent', pic, title, children, foot }: { tone?: 'agent' | 'sun'; pic?: ReactNode; title: string; children?: ReactNode; foot?: ReactNode }) {
  return <div className={`screen w-moment on-${tone}`}><div className="w-mid">{pic ?? <AgentFace side="worker" size={190} mood="happy" />}<h1>{title}</h1>{children}</div>{foot && <footer className="w-foot">{foot}</footer>}</div>
}
export const Waiting = () => <i className="dots big" aria-hidden="true"><b /><b /><b /></i>

export function Go({ children, onClick, icon = <Check /> }: { children: ReactNode; onClick: () => void; icon?: ReactNode }) {
  return <button type="button" className="w-go" onClick={onClick}>{icon}<span>{children}</span></button>
}
/** Cross, mic, tick. The yes is always the widest. */
export function Answers({ onNo, onYes, onMic, no, yes }: { onNo: () => void; onYes: () => void; onMic?: () => void; no?: string; yes?: string }) {
  const t = useT()
  return (
    <div className="w-answers">
      <button type="button" className="no" onClick={onNo}><i><X /></i><span>{no ?? t('no')}</span></button>
      {onMic && <button type="button" className="mic3" onClick={onMic}><i><Microphone weight="fill" /></i><span>{t('speak')}</span></button>}
      <button type="button" className="yes" onClick={onYes}><i><Check /></i><span>{yes ?? t('yes')}</span></button>
    </div>
  )
}

/** The mic for one screen. While it listens, `Hearing` covers the buttons. */
export function useEar(onWords: (words: string, others: string[]) => void) {
  const p = usePhone(); const t = useT()
  const mic = useMic(t.lang, onWords, why => p.toast(t(why === 'none' ? 'no_mic_btn' : `mic_${why}` as Key)))
  return { ...mic, tap: () => { hush(); if (mic.on) mic.stop(); else mic.start() } }
}
export const Bars = () => <span className="w-bars" aria-hidden="true">{[36, 62, 84, 54, 76, 46, 28].map((h, i) => <i key={i} style={{ height: h }} />)}</span>
export function Hearing({ ear, title }: { ear: { on: boolean; partial: string; tap: () => void }; title: string }) {
  const t = useT()
  if (!ear.on) return null
  return <button type="button" className="w-hearing" onClick={ear.tap} aria-label={`${title}. ${t('stop')}`}><Bars /><strong dir="auto" aria-live="polite">{ear.partial || title}</strong></button>
}

/** Says something in the agent's voice, and stops when the screen closes. */
export function useVoice() {
  const t = useT(); const [key] = useState(() => Symbol())
  useEffect(() => () => hush(key), [])
  return (...lines: string[]) => speak(lines.map(text => ({ text })), t.lang, key)
}

/** The way from the worker to the customer. A picture, not a real map: the button below opens the real one. */
export function RouteMap({ look, km }: { look: number; km: string }) {
  return (
    <div className="w-map">
      <svg viewBox="0 0 390 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="390" height="360" fill="#EEF1E4" /><path d="M0 160h140v100H0zM196 0h194v60H196zM196 318h120v60H196z" fill="#DCE8CB" />
        <path d="M-20 60C80 90 150 60 230 130s110 90 200 90" fill="none" stroke="#BFE0EE" strokeWidth="30" />
        <g fill="none" stroke="#fff" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round"><path d="M-10 290h180V214h230M170-10v420M340 214V430M-10 130h180M170 290h170" /></g>
        <path d="M76 290h94V214h70" fill="none" stroke="#A5371B" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 17" />
        <path d="M240 216c-20-28-54-52-54-88a54 54 0 0 1 108 0c0 36-34 60-54 88z" fill="#A5371B" />
        <g transform="translate(196 84)"><Face look={look} size={88} /></g>
        <circle cx="72" cy="290" r="40" fill="#fff" /><g transform="translate(38 256)"><Face look={0} size={58} /></g>
        <rect x="188" y="266" width="112" height="46" rx="23" fill="#fff" /><text x="244" y="297" textAnchor="middle" fontSize="23" fontWeight="800" fill="#2B1610" direction="ltr">{km}</text>
      </svg>
    </div>
  )
}
