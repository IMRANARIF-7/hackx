import { useEffect, useMemo, useState } from 'react'
import { backend, isSample } from './backend/mock'
import { CONFIG } from './config'
import { CustomerApp } from './customer/Customer'
import { Demo, Switch, type Side } from './demo/Demo'
import type { Lang } from './i18n'
import { Phone, PhoneProvider, usePhoneState, type Role } from './phone'
import { SignIn, Welcome } from './start/Start'
import { Chrome } from './ui/Chrome'
import { Alerts, OfflineBar } from './ui/kit'
import { WorkerApp } from './worker/Worker'

export function PhoneView({ phone, framed, onLeave }: { phone: Phone; framed?: boolean; onLeave: () => void }) {
  return <PhoneProvider value={phone}><Shell role={phone.role} framed={framed} onLeave={onLeave} /></PhoneProvider>
}
function Shell({ role, framed, onLeave }: { role: Role; framed?: boolean; onLeave: () => void }) {
  const st = usePhoneState()
  const inside = st.signedIn || !CONFIG.signIn
  return (
    <div className={`device ${framed ? 'framed' : 'solo'}`}><div className={`phone simple ${role} lang-${st.lang}`} dir={st.lang === 'ur' ? 'rtl' : 'ltr'} lang={st.lang === 'ur' ? 'ur' : 'en'}>
      <Chrome />
      <OfflineBar />
      <div className="stagein" key={inside ? st.stack.map(r => r.name + (r.id ?? '')).join('/') : 'in'}>{!inside ? <SignIn onLeave={onLeave} /> : role === 'worker' ? <WorkerApp /> : <CustomerApp />}</div>
      {inside && <Alerts />}
    </div></div>
  )
}

function Solo({ role, lang, onLeave }: { role: Role; lang: Lang; onLeave: () => void }) {
  const phone = useMemo(() => { const p = new Phone(role, `poori-dihari-${role}`); p.set({ lang }); return p }, [role])
  useEffect(() => {
    backend.demo.live({ [role]: true })
    const net = () => backend.demo.setOnline(navigator.onLine)
    addEventListener('online', net); addEventListener('offline', net)
    // With only the worker's phone open, the customers are played by the mock.
    const a = role === 'worker' ? setTimeout(() => { if (!backend.get().me.isNew && !backend.get().workerFeed.some(e => e.kind === 'low_blocked')) backend.demo.lowOffer() }, 6000) : 0
    const b = role === 'worker' ? setTimeout(() => { const mine = backend.get().jobs.filter(j => j.workerId === 'akram'); if (mine.length && mine.every(j => isSample(j.id))) backend.demo.anotherCustomer() }, 9000) : 0
    return () => { clearTimeout(a); clearTimeout(b); removeEventListener('online', net); removeEventListener('offline', net); backend.demo.live({ [role]: false }) }
  }, [role])
  return <PhoneView phone={phone} onLeave={onLeave} />
}

const at = () => { const h = location.hash.slice(1); return h === 'worker' || h === 'customer' || h === 'both' ? h : 'start' }
export function App() {
  const [view, setView] = useState(at)
  const [lang, setLangRaw] = useState<Lang>(() => { try { return (localStorage.getItem('poori-dihari-lang') as Lang) || 'roman' } catch { return 'roman' } })
  const setLang = (l: Lang) => { setLangRaw(l); try { localStorage.setItem('poori-dihari-lang', l) } catch { /* ignore */ } }
  useEffect(() => { const f = () => setView(at()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const go = (v: string) => { location.hash = v; setView(v as ReturnType<typeof at>) }
  const [side, setSide] = useState<Side>('both')
  const present = (x: Side) => { setSide(x); go('both') }
  if (view === 'both') return <Demo lang={lang} side={side} setSide={setSide} onExit={() => { setSide('both'); go('start') }} />
  if (view === 'worker' || view === 'customer') return <><Switch value={view} onPick={present} /><Solo key={view} role={view} lang={lang} onLeave={() => go('start')} /></>
  return <><Switch value={null} onPick={present} /><Welcome lang={lang} setLang={setLang} onRole={go} onDemo={() => present('both')} /></>
}
