// Talking to the agent, over the home screen: by voice, by a picture, or by typing.
import { useEffect, useRef, useState } from 'react'
import { backend } from '../backend/mock'
import type { AgentReply } from '../backend/types'
import type { Key } from '../i18n'
import { useBackend, usePhone, usePhoneState, useT } from '../phone'
import { replyLine } from '../ui/Agent'
import { AgentFace } from '../ui/art'
import { Draw } from '../ui/drawings'
import { ArrowLeft, Microphone, PaperPlane, X } from '../ui/icons'
import { hush } from '../ui/speech'
import { Bars, useEar, useVoice, Waiting } from '../ui/parts'

const Keys = () => <svg className="draw" viewBox="0 0 54 54" width="54" height="54" aria-hidden="true"><rect x="4" y="13" width="46" height="29" rx="7" fill="#2B1610" /><path d="M10 21.500h6M19 21.500h6M28 21.500h6M37 21.500h6M10 29.500h6M19 29.500h6M28 29.500h6M37 29.500h6M18 37h18" stroke="#fff" strokeWidth="4.500" /></svg>

export function Voice({ listen }: { listen: boolean }) {
  const p = usePhone(); const t = useT(); const s = useBackend(); const { chat } = usePhoneState(); const say = useVoice()
  const [typing, setTyping] = useState(false); const [text, setText] = useState(''); const [busy, setBusy] = useState(false)
  const last = chat[chat.length - 1]?.r; const asked = [...chat].reverse().find(m => m.me)?.me
  const send = async (words: string) => {
    if (!words.trim() || busy) return
    if (!s.online) return p.toast(t('offline_try'))
    setText(''); setBusy(true); hush(); ear.stop()
    p.set({ chat: [...p.get().chat, { me: words.trim() }] })
    const r = await backend.askAgent('worker', words)
    p.set({ chat: [...p.get().chat, { r }] }); setBusy(false); say(replyLine(r, t, backend.get()))
  }
  const ear = useEar(words => send(words))
  const first = useRef(listen)
  useEffect(() => { if (first.current) { first.current = false; ear.tap() } }, [])
  const act = (r: AgentReply) => (r.kind === 'best' ? p.replace('offer', r.jobId) : p.replace('terms'))
  const ask = (k: Key) => <button type="button" key={k} onClick={() => send(t(k))}>{t(k)}</button>
  return (
    <div className="w-over">
      <button type="button" className="veil-hit" aria-label={t('close')} onClick={() => p.back()} />
      <section className="w-voice" role="dialog" aria-modal="true" aria-label={t('my_agent')}>
        <button type="button" className="w-close" aria-label={t('close')} onClick={() => p.back()}><X /></button>
        {(busy || last) && <div className="w-reply" aria-live="polite">{asked && <small dir="auto">{asked}</small>}<p><AgentFace side="worker" size={52} mood="happy" />{busy ? <Waiting /> : <strong>{replyLine(last!, t, s)}</strong>}</p>
          {!busy && last && ['best', 'terms'].includes(last.kind) && <button type="button" className="w-see" onClick={() => act(last)}>{t(last.kind === 'terms' ? 'my_terms' : 'see_job')}<ArrowLeft className="turn" /></button>}</div>}
        {typing ? <>
          <form className="composer" onSubmit={e => { e.preventDefault(); send(text) }}>
            <input id="ask-worker" value={text} dir="auto" maxLength={160} placeholder={t('type_here')} aria-label={t('type_here')} autoFocus onChange={e => setText(e.target.value)} />
            <button type="submit" className="mic" aria-label={t('send')}><PaperPlane /></button>
          </form>
          <div className="w-asks">{(['q_best', 'q_target', 'my_terms'] as Key[]).map(ask)}</div>
        </> : <button type="button" className="w-say" onClick={ear.tap}>{ear.on ? <Bars /> : <i><Microphone weight="fill" /></i>}<strong dir="auto">{ear.on ? ear.partial || t('w_speak') : t('speak')}</strong></button>}
        <div className="w-three">
          <button type="button" onClick={() => send(t('q_earned'))}><Draw name="cash" size={54} /><span>{t('w_money')}</span></button>
          <button type="button" onClick={() => send(t('q_off'))}><Draw name="charpai" size={54} /><span>{t('w_off')}</span></button>
          <button type="button" aria-pressed={typing} onClick={() => { ear.stop(); setTyping(!typing) }}>{typing ? <i className="w-smallmic"><Microphone weight="fill" /></i> : <Keys />}<span>{t(typing ? 'speak' : 'w_write')}</span></button>
        </div>
      </section>
    </div>
  )
}
