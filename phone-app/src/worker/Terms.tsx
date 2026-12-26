// The worker's own conditions, so every worker has their own agent. They say them, or tap the pictures; the agent keeps to them on every job.
import { useEffect, useRef, useState, type ComponentType } from 'react'
import { backend } from '../backend/mock'
import type { Term } from '../backend/types'
import type { Key } from '../i18n'
import { useBackend, usePhone, useT } from '../phone'
import { Banknote, CaretRight, Check, ClipboardList, Feather, HomeSmile, Hourglass, MapPin, Microphone, MoneyBag, MoonStars, Star, X, type IconProps } from '../ui/icons'
import { Btn, Say, Screen } from '../ui/kit'
import { hush, speak, useMic } from '../ui/speech'
import { Bot } from './OfferChat'

const TERMS: [Term, ComponentType<IconProps>][] = [
  ['light', Feather], ['pay', MoneyBag], ['near', MapPin], ['short', Hourglass], ['day', HomeSmile], ['cash', Banknote], ['stars', Star], ['friday', MoonStars],
]
const chosen = (terms: Term[]) => TERMS.filter(([x]) => terms.includes(x))
const OWN_MAX = 3

/** On the home screen: asks for the conditions, then shows them as small pictures. */
export function TermsStrip() {
  const t = useT(); const p = usePhone(); const { terms, ownTerms } = useBackend().me; const list = chosen(terms); const some = list.length + ownTerms.length > 0
  return (
    <button type="button" className={`termstrip ${some ? '' : 'new'}`} onClick={() => p.go('terms')} aria-label={some ? `${t('my_terms')}: ${list.map(([x]) => t(`tm_${x}`)).join(', ')}` : undefined}>
      <ClipboardList weight="fill" /><b>{t(some ? 'my_terms' : 'tell_terms')}</b>
      {some && <span>{list.slice(0, 3).map(([x, Icon]) => <i key={x}><Icon weight="fill" /></i>)}{list.length + ownTerms.length > Math.min(3, list.length) && <em>+{list.length + ownTerms.length - Math.min(3, list.length)}</em>}</span>}
      <CaretRight className="flip" />
    </button>
  )
}

/** On a job offer: the conditions this job meets. */
export function TermsMet({ terms }: { terms: Term[] }) {
  const t = useT()
  return <p className="termsmet"><Check weight="bold" /><b>{t('terms_ok')}</b><span>{chosen(terms).slice(0, 5).map(([x, Icon]) => <i key={x} role="img" aria-label={t(`tm_${x}`)}><Icon weight="fill" /></i>)}</span></p>
}

export function TermsChat() {
  const t = useT(); const p = usePhone(); const { terms, ownTerms } = useBackend().me
  const [said, setSaid] = useState(''); const [reply, setReply] = useState(''); const [busy, setBusy] = useState(false)
  const [key] = useState(() => Symbol()); const end = useRef<HTMLDivElement>(null)
  const say = (...lines: string[]) => speak(lines.map(text => ({ text })), t.lang, key)
  useEffect(() => { hush(); say(t('terms_ask')); return () => hush(key) }, [])
  useEffect(() => { if (said) end.current?.scrollIntoView({ block: 'end' }) }, [said, reply, busy])

  const names = (list: Term[], own: string[]) => [...chosen(list).map(([x]) => t(`tm_${x}`)), ...own]
  const save = (list: Term[], own: string[]) => { backend.setTerms(list, own); const all = names(list, own); return all.length ? [t('terms_now'), ...all] : [t('terms_none')] }
  const answer = (lines: string[]) => { setReply(lines.length > 1 ? `${lines[0]} ${lines.slice(1).join(t.lang === 'ur' ? '، ' : ', ')}` : lines[0]); say(...lines) }
  const toggle = (x: Term) => { const on = !terms.includes(x); save(on ? [...terms, x] : terms.filter(y => y !== x), ownTerms); setSaid(''); setReply(''); if (on) say(t(`tm_${x}`)); else hush(key) }
  const heard = async (words: string) => {
    setSaid(words); setReply(''); setBusy(true)
    const h = await backend.hearTerms(words); setBusy(false)
    const me = backend.get().me // it may have changed while the agent was thinking
    if (!h.add.length && !h.remove.length && !h.own) return answer([t('terms_unclear')])
    answer(save([...me.terms.filter(x => !h.remove.includes(x)), ...h.add.filter(x => !me.terms.includes(x))], h.own && !me.ownTerms.includes(h.own) ? [...me.ownTerms, h.own].slice(-OWN_MAX) : me.ownTerms))
  }
  const mic = useMic(t.lang, words => heard(words), why => p.toast(t(why === 'none' ? 'no_mic_btn' : `mic_${why}` as Key)))
  const tapMic = () => { hush(); if (mic.on) mic.stop(); else mic.start() }

  return (
    <div className="screen agentscreen offerchat termschat">
      <Screen title={t('my_terms')} reader={false} foot={<>
        <button type="button" className={`talkmic big ${mic.on ? 'on' : ''}`} onClick={tapMic}><Microphone weight="fill" /><span dir="auto">{mic.on ? mic.partial || t('listening') : t('say_terms')}</span></button>
        <Btn className="done" icon={<Check weight="bold" />} onClick={() => p.back()}>{t('ok')}</Btn>
      </>}>
        <div className="askline"><Bot><p>{t('terms_ask')}</p></Bot><Say lines={[t('terms_ask'), ...TERMS.map(([x]) => t(`tm_${x}`))]} /></div>
        <div className="termgrid" role="group" aria-label={t('my_terms')}>{TERMS.map(([x, Icon]) => (
          <button type="button" key={x} aria-pressed={terms.includes(x)} onClick={() => toggle(x)}><i><Icon weight="fill" /></i><span>{t(`tm_${x}`)}</span>{terms.includes(x) && <em><Check weight="bold" /></em>}</button>
        ))}</div>
        {ownTerms.length > 0 && <ul className="ownterms">{ownTerms.map(x => <li key={x}><span dir="auto">{x}</span><button type="button" aria-label={`${t('remove')}: ${x}`} onClick={() => save(terms, ownTerms.filter(y => y !== x))}><X weight="bold" /></button></li>)}</ul>}
        {said && <p className="msg me" dir="auto">{said}</p>}
        {busy && <Bot><i className="dots"><b /><b /><b /></i></Bot>}
        {reply && <Bot><p>{reply}</p></Bot>}
        <div ref={end} />
      </Screen>
    </div>
  )
}
