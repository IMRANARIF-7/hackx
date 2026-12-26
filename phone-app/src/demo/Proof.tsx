// For the judges: what the two agents really wrote, straight from the database.
import { useEffect, useRef } from 'react'
import { proof } from '../backend/mock'
import { useBackend } from '../phone'

const WHO: Record<string, string> = { sana: 'Sana', akram: 'Akram', hamid: 'Mr Hamid', kashif: 'Kashif Store', khan: 'Mrs Khan' }
const name = (x: string) => { const [side, id] = x.split(':'); return side === 'referee' ? 'Referee' : side === 'platform' ? 'the app' : WHO[id] ?? id.charAt(0).toUpperCase() + id.slice(1) }
const TOOL: Record<string, string> = { fair_min: 'fair pay', distance_km: 'distance' }

export function Proof() {
  useBackend() // draws again whenever something new arrives
  const p = proof(); const box = useRef<HTMLOListElement>(null)
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }) }, [p.log.length])
  const said = p.log.filter(m => m.source); const byAi = said.filter(m => m.source === 'claude').length
  const mode = !p.reachable ? ['off', 'Server not running'] : said.length ? (byAi === said.length ? ['ai', 'Live AI agents'] : byAi ? ['mix', `AI wrote ${byAi} of ${said.length} messages`] : ['off', 'Backup rules, not AI']) : p.ai ? ['ai', 'AI key found'] : ['off', 'No AI key: backup rules']
  return (
    <section className="proof" aria-label="What the agents say">
      <h2>What the agents say <em className={mode[0]}>{mode[1]}</em></h2>
      {!p.log.length ? <p className="small">Send an agent, or tap Yes under "Want work tomorrow?", and their messages appear here.</p> : <ol ref={box}>{p.log.map(m => (
        <li key={m.id} className={`${m.from.split(':')[0]} ${m.type}`}>
          <b>{name(m.from)}{m.from.includes(':') ? "'s agent" : ''} <i>to {name(m.to)}</i></b>
          {m.price ? <strong>Rs {Math.round(m.price).toLocaleString('en')} in total</strong> : null}
          <p>{m.text}</p>
          {(m.source || m.tools.length > 0) && <small>{m.source === 'claude' ? 'AI' : m.source === 'rules' ? 'Backup rule' : ''}{m.tools.map((x, i) => <span key={i}> · checked {TOOL[x.name] ?? x.name}: {String(x.result)}</span>)}</small>}
        </li>))}</ol>}
    </section>
  )
}
