import { Backspace, CaretRight, CheckCircle, DeviceMobile } from '../ui/icons'
import { useState } from 'react'
import { backend } from '../backend/mock'
import type { Trade } from '../backend/types'
import { CONFIG } from '../config'
import { makeT, type Lang } from '../i18n'
import { useBackend, usePhone, useT, type Role } from '../phone'
import { AgentFace, Face, Mark, TradePic } from '../ui/art'
import { Chrome } from '../ui/Chrome'
import { Lahore } from '../ui/Lahore'
import { Btn, Screen, Stepper, tradeKey } from '../ui/kit'

export const LANGS: [Lang, string][] = [['ur', 'اردو'], ['roman', 'Roman Urdu'], ['en', 'English']]
export const TRADES: Trade[] = ['paint', 'tap', 'electric', 'labour', 'brick', 'wood']

export function LangPick({ lang, onPick }: { lang: Lang; onPick: (l: Lang) => void }) {
  return <div className="langs" role="group">{LANGS.map(([l, name]) => <button type="button" key={l} lang={l === 'ur' ? 'ur' : 'en'} className={l === 'ur' ? 'ur' : ''} aria-pressed={lang === l} onClick={() => onPick(l)}>{name}</button>)}</div>
}

/** First screen: language on top, then one question with two pictures. */
export function Welcome({ lang, setLang, onRole, onDemo }: { lang: Lang; setLang: (l: Lang) => void; onRole: (r: Role) => void; onDemo: () => void }) {
  const t = makeT(lang)
  return (
    <div className="device solo"><div className={`phone start lang-${lang}`} dir={lang === 'ur' ? 'rtl' : 'ltr'} lang={lang === 'ur' ? 'ur' : 'en'}>
      <Chrome />
      <div className="welcome">
        <div className="brandrow"><Mark size={36} /><h1>{t('app')}</h1></div>
        <LangPick lang={lang} onPick={setLang} />
        <h2>{t('who_are_you')}</h2>
        <button type="button" className="who worker" onClick={() => onRole('worker')}><Face look={0} size={64} /><strong>{t('i_need_work')}</strong><CaretRight weight="bold" className="flip" /></button>
        <button type="button" className="who customer" onClick={() => onRole('customer')}><Face look={4} size={64} /><strong>{t('i_need_worker')}</strong><CaretRight weight="bold" className="flip" /></button>
        <button type="button" className="demo-link" onClick={onDemo}><DeviceMobile weight="fill" /><DeviceMobile weight="fill" />{t('see_both')}</button>
      </div>
      <Lahore time="night" />
    </div></div>
  )
}

function Keypad({ onKey }: { onKey: (k: string) => void }) {
  const t = useT()
  return <div className="keypad" dir="ltr">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '<'].map((k, i) => k === ''
    ? <span key={i} /> : <button type="button" key={k} aria-label={k === '<' ? t('delete_digit') : k} onClick={() => onKey(k)}>{k === '<' ? <Backspace weight="bold" /> : k}</button>)}</div>
}

export function SignIn({ onLeave }: { onLeave: () => void }) {
  const p = usePhone(); const t = useT(); const { online } = useBackend()
  const [step, setStep] = useState<'number' | 'code' | 'trade' | 'wage'>('number')
  const [num, setNum] = useState(CONFIG.testNumber)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [trade, setTrade] = useState<Trade>('paint')
  const [wage, setWage] = useState(1800)
  const nice = (n: string) => (n.length > 4 ? `${n.slice(0, 4)} ${n.slice(4)}` : n)
  const tone = p.role === 'worker' ? 'yellow' : 'brick'

  if (step === 'number') return (
    <Screen title={t('your_number')} onBack={onLeave} tone={tone} className="signin"
      foot={<Btn kind={tone === 'brick' ? 'yellow' : 'main'} onClick={() => { if (!online) return p.toast(t('offline_try')); if (!/^03\d{9}$/.test(num)) return setErr(t('number_wrong')); setErr(''); setCode(''); setStep('code') }}>{t('send_code')}</Btn>}>
      <div className="entry" dir="ltr" aria-live="polite">{nice(num) || <i>03__ _______</i>}</div>
      <p className="err" role="alert">{err}</p>
      <Keypad onKey={k => { setErr(''); setNum(k === '<' ? num.slice(0, -1) : (num + k).slice(0, 11)) }} />
    </Screen>
  )
  if (step === 'code') {
    const key = (k: string) => {
      setErr('')
      const c = k === '<' ? code.slice(0, -1) : (code + k).slice(0, 4)
      setCode(c)
      if (c.length < 4) return
      if (c !== CONFIG.testCode) { setErr(t('code_wrong')); setTimeout(() => setCode(''), 500); return }
      if (p.role === 'worker' && num !== CONFIG.testNumber) setStep('trade')
      else p.set({ signedIn: true })
    }
    return (
      <Screen title={t('enter_code')} onBack={() => setStep('number')} tone={tone} className="signin"
        foot={<Btn kind="quiet" onClick={() => { setCode(''); p.toast(t('code_sent', { n: nice(num) })) }}>{t('code_again')}</Btn>}>
        <p className="center">{t('code_sent', { n: '\u2066' + nice(num) + '\u2069' })}</p>
        <div className={`codeboxes ${err ? 'bad' : ''}`} dir="ltr">{[0, 1, 2, 3].map(i => <span key={i}>{code[i] ?? ''}</span>)}</div>
        <p className="err" role="alert">{err || <small>{t('code_demo')}</small>}</p>
        <Keypad onKey={key} />
      </Screen>
    )
  }
  if (step === 'trade') return (
    <Screen title={t('what_work')} onBack={() => setStep('number')} foot={<Btn onClick={() => setStep('wage')}>{t('next')}</Btn>}>
      <TradeGrid value={trade} onPick={setTrade} />
    </Screen>
  )
  return (
    <Screen title={t('day_wage')} onBack={() => setStep('trade')}
      foot={<Btn onClick={() => { backend.setUpWorker(trade, wage); p.set({ signedIn: true }) }}>{t('start')}</Btn>}>
      <Stepper label={t('day_wage')} value={wage} min={1000} max={5000} step={100} onChange={setWage} show={t.rs(wage)} />
      <div className="tip"><AgentFace side="worker" size={40} /><p>{t('day_wage_help')}</p></div>
    </Screen>
  )
}

export function TradeGrid({ value, onPick }: { value?: Trade; onPick: (t: Trade) => void }) {
  const t = useT()
  return <div className="trades">{TRADES.map(x => (
    <button type="button" key={x} aria-pressed={value === undefined ? undefined : value === x} onClick={() => onPick(x)}><TradePic trade={x} size={44} /><span>{t(tradeKey(x))}</span>{value === x && <CheckCircle weight="fill" className="tick" />}</button>
  ))}</div>
}

export function Settings({ language }: { language?: boolean }) {
  const p = usePhone(); const t = useT()
  return (
    <section className="settings">{language && <><h2>{t('language')}</h2><LangPick lang={t.lang} onPick={lang => { p.set({ lang }); try { localStorage.setItem('poori-dihari-lang', lang) } catch { /* ignore */ } }} /></>}
      <a className="btn soft" href={`tel:${CONFIG.ngoPhone}`}><span>{t('help')}: {t('call_ngo')}</span></a>
      <Btn kind="quiet" onClick={() => { p.set({ signedIn: false, stack: [{ name: 'home' }] }); if (!CONFIG.signIn && location.hash !== '#both') location.hash = '' }}>{t('sign_out')}</Btn></section>
  )
}
