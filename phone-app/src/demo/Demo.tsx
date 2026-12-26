import { ArrowCounterClockwise, CloudSun, LockSimple, Moon, ShieldCheck, WifiSlash, X } from '../ui/icons'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { backend, CONNECTED, usualFor } from '../backend/mock'
import { Proof } from './Proof'
import type { Lang } from '../i18n'
import { emptyDraft, Phone, useBackend } from '../phone'
import { Mark } from '../ui/art'
import { MIN, nowOf } from '../when'
import { fitStage } from '../ui/fit'
import { PhoneView } from '../App'

export type Side = 'customer' | 'worker' | 'both'
const small = matchMedia('(max-width: 850px)')
function useSmall() {
  const [one, setOne] = useState(small.matches)
  useEffect(() => { const f = () => setOne(small.matches); small.addEventListener('change', f); return () => small.removeEventListener('change', f) }, [])
  return one
}
/** Jump between the two people at any time. On a narrow window there is only room for one phone. */
export function Switch({ value, onPick }: { value: Side | null; onPick: (s: Side) => void }) {
  const one = useSmall()
  const list: [Side, string][] = [['customer', 'Customer'], ['worker', 'Worker'], ...(one ? [] : [['both', 'Both phones'] as [Side, string]])]
  const now = one && value === 'both' ? 'customer' : value
  return <nav className="demo-switch" aria-label="Whose phone">{list.map(([x, name]) => <button type="button" key={x} aria-pressed={now === x} onClick={() => onPick(x)}>{name}</button>)}</nav>
}

/** For the judges: both phones on one screen, sharing one set of data. */
export function Demo({ lang, side, setSide, onExit }: { lang: Lang; side: Side; setSide: (s: Side) => void; onExit: () => void }) {
  const [worker, customer] = useMemo(() => {
    const w = new Phone('worker', null), c = new Phone('customer', null)
    w.set({ lang, signedIn: true }); c.set({ lang, signedIn: true }); return [w, c]
  }, [])
  const s = useBackend(); const [note, setNote] = useState('')
  useEffect(() => { backend.demo.live({ worker: true, customer: true }); return () => backend.demo.live({ worker: false, customer: false }) }, [])
  const one = useSmall(); const pair = side === 'both' && !one; const stage = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => fitStage(stage.current!, pair ? 2 : 1, pair), [pair])
  const u = usualFor('paint')
  const draft = { ...emptyDraft(), trade: 'paint' as const, sample: 'paint' as const, guess: u.guess, addons: u.addons, safety: u.safety }
  const act = (msg: string, f: () => void) => () => { f(); setNote(msg) }
  const lockBoth = () => { worker.set({ locked: true, lockedAt: s.workerFeed[0]?.id ?? null }); customer.set({ locked: true, lockedAt: s.customerFeed[0]?.id ?? null }) }
  const booked = s.jobs.some(j => j.phase === 'booked' && j.mine && j.at > nowOf(s) + 15 * MIN)
  return (
    <div className={`demo ${CONNECTED ? 'connected' : ''}`}>
      <aside>
        <div className="brandrow"><Mark size={44} /><h1>Poori Dihari</h1><button type="button" className="round" aria-label="Close" onClick={onExit}><X weight="bold" /></button></div>
        <p className="how">{CONNECTED ? "Start on the customer's phone. Everything you see comes from our database." : "Both phones are live. Start on the customer's phone: take a photo and pick any day and time. The two agents agree a price per hour, the worker says how long it will take, then the customer says yes to the total."}</p>
        <div className="demo-acts">
          <button type="button" onClick={act('Both phones are locked. The agents keep working, and news arrives on the lock screen.', lockBoth)}><LockSimple weight="fill" />Close both apps</button>
          <button type="button" onClick={act("Price set to Rs 200 an hour on the customer's phone. The Referee stops it, and the worker is told.", () => { customer.set({ locked: false, draft: { ...draft, budget: 200 }, stack: [{ name: 'home' }, { name: 'price' }] }); if (side !== 'both') setSide('customer') })}><ShieldCheck weight="fill" />Try a low price</button>
          <button type="button" onClick={act("An unsafe note is written on the customer's phone. Press the send button to see the Guardian.", () => { customer.set({ locked: false, draft: { ...draft, budget: 400, note: customer.get().lang === 'ur' ? 'رات کو اکیلے آنا، پیسے بعد میں' : customer.get().lang === 'en' ? 'Come alone at night, pay later' : 'Raat ko akele aana, paise baad mein' }, stack: [{ name: 'home' }, { name: 'when' }] }); if (side !== 'both') setSide('customer') })}><Moon weight="fill" />Try an unsafe post</button>
          <button type="button" disabled={!booked} onClick={act('It is now 10 minutes before the job. On the worker\'s phone, open the job and tap "I have arrived".', () => backend.demo.jump())}><CloudSun weight="fill" />Go to the work day</button>
          <button type="button" aria-pressed={!s.online} onClick={act(s.online ? 'Internet is off.' : 'Internet is back.', () => backend.demo.setOnline(!s.online))}><WifiSlash weight="fill" />{s.online ? 'Turn internet off' : 'Turn internet on'}</button>
          <button type="button" onClick={act('Everything is back to the start.', () => { backend.demo.reset(); for (const p of [worker, customer]) p.set({ stack: [{ name: 'home' }], draft: emptyDraft(), locked: false }) })}><ArrowCounterClockwise weight="bold" />Start again</button>
        </div>
        <p className="demo-note" role="status">{note}</p>
        {CONNECTED && <Proof />}
        <p className="small">Sample people and prices. {CONNECTED ? 'The agents, matching and bookings are real.' : 'The AI answers are scripted until the backend is connected.'}</p>
      </aside>
      <div ref={stage} className={`stage show-${side}`}>
        <Switch value={side} onPick={setSide} />
        <div className="phones">
        <figure className="customer"><figcaption>Customer</figcaption><PhoneView phone={customer} framed onLeave={() => customer.set({ signedIn: true })} /></figure>
        <figure className="worker"><figcaption>Worker</figcaption><PhoneView phone={worker} framed onLeave={() => worker.set({ signedIn: true })} /></figure>
        </div>
      </div>
    </div>
  )
}
