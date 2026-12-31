// Who the agent is talking to, best first. Tapping one shows the two agents bargaining.
import type { State, Talk } from '../backend/types'
import type { Key } from '../i18n'
import { useBackend, usePhone, useT } from '../phone'
import { Face } from '../ui/art'
import { StallPicture } from '../ui/Bazaar'
import { Draw, rideFor } from '../ui/drawings'
import { ArrowLeft, Check } from '../ui/icons'
import { myOffer } from '../ui/kit'
import { agentNow } from './Home'
import { Moment, Stage, TopBar, Waiting } from '../ui/parts'

/** Why the agent leaves this one, if it does. */
const against = (s: State, x: Talk): Key | null => {
  const no = myOffer(s)?.why?.others.find(o => o.id === x.id)?.no ?? x.breaks
  return no ? `no_${no}` as Key : x.status === 'low' ? 'st_low' : null
}
export function Talks() {
  const s = useBackend(); const t = useT(); const p = usePhone(); const agent = agentNow(s, t); const offer = myOffer(s)
  const resting = !s.me.verified || (!offer && !agent.busy)
  const list = [...s.talks].sort((a, b) => Number(!!b.top) - Number(!!a.top)).slice(0, 3)
  if (resting || !list.length) return <div className="w-with"><TopBar /><Moment title={agent.line}>{!s.me.verified && <p>{t('ngo_check_sub')}</p>}{agent.busy && <Waiting />}</Moment></div>
  const lead = list[0].top ? list[0] : null
  const said = (x: Talk) => (s.jobs.some(j => j.id === x.id && j.phase === 'talking') ? 0 : x.rate) // still bargaining, so no price yet
  return (
    <Stage className="w-talks" pic={<StallPicture say={lead && said(lead) ? `${t.rs(said(lead))}?` : t('bz_salam')} />}>
      <h1>{agent.line}</h1>
      <ul>{list.map(x => {
        const no = against(s, x); const top = x === lead; const rate = said(x)
        return (
          <li key={x.id} className={top ? 'top' : no ? 'no' : ''}><button type="button" onClick={() => (offer?.id === x.id ? p.go('offer', x.id) : p.go('talk', x.id))}>
            <span className="w-face"><Face look={s.customers[x.customer[0]]?.look ?? 7} size={top ? 84 : 66} />{top && <i><Check /></i>}</span>
            <span className="w-who">{rate > 0 && <strong>{t.rs(rate)}{top && <small>{t.rate(rate).replace(t.rs(rate), '').trim()}</small>}</strong>}<span>{t.pick(x.customer)}</span><span>{t('km', { n: x.km })}</span></span>
            {top && offer ? <i className="w-next"><ArrowLeft className="turn" /></i> : <span className="w-state">{no ? <>{no === 'no_far' && <Draw name={rideFor(Math.max(x.km, 11))} size={44} />}{t(no)}</> : <><Waiting />{t(x.status === 'waiting' ? 'st_waiting' : 'st_talking')}</>}</span>}
          </button></li>
        )
      })}</ul>
    </Stage>
  )
}
