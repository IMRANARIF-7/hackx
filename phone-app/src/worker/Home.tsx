// The worker's first screen: his money, what his agent is doing, and three big buttons.
import { CONNECTED, workerById } from '../backend/mock'
import type { State } from '../backend/types'
import type { T } from '../i18n'
import { useBackend, usePhone, useT } from '../phone'
import { AgentFace, Face, Scene, TradePic } from '../ui/art'
import { ArrowLeft, Check, Microphone } from '../ui/icons'
import { earned, Listen, myJobs, myOffer, Ring, tradeKey, useSay, whoKey } from '../ui/kit'
import { Lahore } from '../ui/Lahore'
import { nowOf, ringDay, sameDay } from '../when'

/** What the agent is doing, in a few words. */
export function agentNow(s: State, t: T) {
  const day = ringDay(s, 'akram'); const full = earned(s, day) >= s.me.target
  if (!s.me.verified) return { busy: false, line: t('ngo_check') }
  if (myOffer(s)) return { busy: false, line: t('w_new') }
  if (full) return { busy: false, line: t('agent_done') }
  if (!s.me.available) return { busy: false, line: t('agent_resting') }
  const n = s.talks.slice(0, 2).filter(x => !x.breaks && (!CONNECTED || x.status === 'talking')).length
  return { busy: true, line: t('w_looking'), more: n ? (n === 1 ? t('talking_1') : t('talking_n', { n })) : undefined }
}
export const upcoming = (s: State) => s.jobs.filter(j => j.workerId === 'akram' && ['booked', 'working', 'finished'].includes(j.phase)).sort((a, b) => a.at - b.at)

export function Home() {
  const s = useBackend(); const t = useT(); const p = usePhone()
  const day = ringDay(s, 'akram'); const today = sameDay(day, nowOf(s))
  const sum = earned(s, day); const left = Math.max(0, s.me.target - sum); const full = left === 0
  const words = full ? t('ring_full', { rs: t.rs(sum) }) : t(today ? 'ring_aaj' : 'ring_kal', { rs: t.rs(sum), left: t.rs(left) })
  const [, say] = useSay([words]); const offer = myOffer(s); const agent = agentNow(s, t)
  const jobs = upcoming(s); const soon = jobs.filter(j => sameDay(j.at, day)).length
  return (
    <div className={`screen w-home ${offer ? 'offered' : ''}`}>
      <Lahore time="morning" />
      <header className="w-hello">
        <button type="button" className="avatar" aria-label={t('my_card')} onClick={() => p.go('card')}><Face look={0} size={58} /></button>
        <strong>{s.me.isNew ? t(whoKey(s.me.trade)) : t.pick(workerById('akram').name)}</strong><Listen />
      </header>
      <main className="w-day">
        <h1>{t(today ? 'today' : 'tomorrow')}</h1>
        <button type="button" className="ringbtn" onClick={say} aria-label={words}><Ring parts={myJobs(s, day).map(j => j.price)} target={s.me.target}>{sum > 0 && <Check />}<strong>{t.rs(sum)}</strong></Ring></button>
        <p>{full ? t('day_full') : t('more_needed', { rs: t.rs(left) })}</p>
      </main>
      {offer ? (
        <button type="button" className="w-best" onClick={() => p.go('offer', offer.id)}>
          <Scene trade={offer.trade} photo={offer.photo} /><span><strong>{t('best_job')}</strong><small>{t(tradeKey(offer.trade))} · {t.rate(offer.rate)}</small></span><em>{t('want_it')}<ArrowLeft className="turn" /></em>
        </button>
      ) : (
        <button type="button" className="w-agent" onClick={() => p.go('talks')}>
          <AgentFace side="worker" size={66} mood={agent.busy ? 'awake' : 'rest'} /><span><strong>{agent.line}</strong>{agent.more && <small>{agent.more}</small>}</span>{agent.busy && <i className="dots big"><b /><b /><b /></i>}
        </button>
      )}
      <nav className="w-nav">
        <button type="button" onClick={() => (jobs[0] ? p.go('job', jobs[0].id) : p.go('calendar'))}><i className="sun"><TradePic trade={jobs[0]?.trade ?? s.me.trade} size={52} /></i>{soon > 0 && <em>{soon}</em>}<span>{t('work')}</span></button>
        <button type="button" className="mid" onClick={() => (offer ? p.go('offer', offer.id) : p.go('agent', 'mic'))}><i><Microphone weight="fill" /></i><span>{t('speak')}</span></button>
        <button type="button" onClick={() => p.go('more')}><i className="clay"><svg viewBox="0 0 24 24" width="40" height="40" fill="currentColor" aria-hidden="true"><path d="M5.400 3h3.200A2.400 2.400 0 0 1 11 5.400v3.200A2.400 2.400 0 0 1 8.600 11H5.400A2.400 2.400 0 0 1 3 8.600V5.400A2.400 2.400 0 0 1 5.400 3zM15.400 3h3.200A2.400 2.400 0 0 1 21 5.400v3.200a2.400 2.400 0 0 1-2.400 2.400h-3.200A2.400 2.400 0 0 1 13 8.600V5.400A2.400 2.400 0 0 1 15.400 3zM5.400 13h3.200a2.400 2.400 0 0 1 2.400 2.400v3.200A2.400 2.400 0 0 1 8.600 21H5.400A2.400 2.400 0 0 1 3 18.600v-3.200A2.400 2.400 0 0 1 5.400 13zM15.400 13h3.200a2.400 2.400 0 0 1 2.400 2.400v3.200a2.400 2.400 0 0 1-2.400 2.400h-3.200a2.400 2.400 0 0 1-2.400-2.400v-3.200a2.400 2.400 0 0 1 2.400-2.400z" /></svg></i><span>{t('w_more')}</span></button>
      </nav>
    </div>
  )
}
