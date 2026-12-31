// Everything the worker needs less often, as large pictures. Nothing here is more than one tap away.
import { backend } from '../backend/mock'
import { CONFIG } from '../config'
import { useBackend, usePhone, usePhoneState, useT } from '../phone'
import { LANGS } from '../start/Start'
import { Draw, type Drawing } from '../ui/drawings'
import { Phone as PhoneIcon } from '../ui/icons'
import { TopBar } from '../ui/parts'

export function More() {
  const s = useBackend(); const t = useT(); const p = usePhone(); const { lang, seen } = usePhoneState()
  const at = s.workerFeed.findIndex(e => e.id === seen); const fresh = at < 0 ? s.workerFeed.length : at; const off = !s.me.available
  const tile = (name: Drawing, label: string, to: string, tone: string, badge = 0) => <button type="button" className={tone} onClick={() => p.go(to)}><Draw name={name} />{badge > 0 && <em>{badge}</em>}<strong>{label}</strong></button>
  const leave = () => { p.set({ signedIn: false, stack: [{ name: 'home' }] }); if (!CONFIG.signIn && location.hash !== '#both') location.hash = '' }
  return (
    <div className="screen w-more">
      <TopBar />
      <main className="w-tiles">
        {tile('calendar', t('w_calendar'), 'calendar', 'clay')}
        {tile('card', t('my_card'), 'card', 'sun')}
        {tile('terms', t('tp_terms'), 'terms', 'sun')}
        {tile('bell', t('news'), 'news', 'clay', fresh)}
        <button type="button" className="sky" role="switch" aria-checked={off} onClick={() => backend.setAvailable(off)}><Draw name="charpai" /><i className="w-switch" /><strong>{t('w_off')}</strong></button>
        <a className="leaf" href={`tel:${CONFIG.ngoPhone}`} aria-label={`${t('help')}: ${t('call_ngo')}`}><i className="w-phone"><PhoneIcon weight="fill" /></i><strong>{t('help')}</strong></a>
      </main>
      <footer className="w-langs"><div role="group" aria-label={t('w_lang')}>{LANGS.map(([l, name]) => <button type="button" key={l} lang={l === 'ur' ? 'ur' : 'en'} className={l === 'ur' ? 'ur' : ''} aria-pressed={lang === l} onClick={() => p.set({ lang: l })}>{l === 'roman' ? 'Roman' : name}</button>)}</div>
        <button type="button" className="w-out" aria-label={t('sign_out')} onClick={leave}><svg className="flip" viewBox="0 0 24 24" width="32" height="32" aria-hidden="true"><path d="M13 4H7.500A2.500 2.500 0 0 0 5 6.500v11A2.500 2.500 0 0 0 7.500 20H13M10.500 12H20m-4-4.500l4.500 4.500-4.500 4.500" fill="none" stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" /></svg></button></footer>
    </div>
  )
}
