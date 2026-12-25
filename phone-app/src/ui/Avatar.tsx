// The agents' look: a calm, modelled assistant with a pearl helmet and a glass visor. Worker's agent: green work vest. Customer's agent: amber jacket.
import { useId } from 'react'

export type Mood = 'awake' | 'rest' | 'happy' | 'firm' | 'talk'
type Side = 'worker' | 'customer'
const LOOK = {
  worker: { hi: '#35B87A', mid: '#17804A', lo: '#0A4A2A', eye: '#8CFFD0', bg: ['#EAF8F0', '#A9DDC1'] },
  customer: { hi: '#FFD76A', mid: '#EFA51C', lo: '#A66506', eye: '#FFE9A8', bg: ['#FFF6DD', '#FFD98C'] },
}

function Paints({ id, side }: { id: string; side: Side }) {
  const c = LOOK[side]
  return (
    <defs>
      <radialGradient id={`${id}s`} cx=".36" cy=".2" r=".95"><stop offset="0" stopColor="#fff" /><stop offset=".45" stopColor="#F1F2F7" /><stop offset=".8" stopColor="#C9CDDA" /><stop offset="1" stopColor="#9AA0B5" /></radialGradient>
      <linearGradient id={`${id}v`} x1=".2" y1="0" x2=".7" y2="1"><stop offset="0" stopColor="#33466B" /><stop offset=".5" stopColor="#131E36" /><stop offset="1" stopColor="#0A1020" /></linearGradient>
      <linearGradient id={`${id}b`} x1=".25" y1="0" x2=".75" y2="1"><stop offset="0" stopColor={c.hi} /><stop offset=".45" stopColor={c.mid} /><stop offset="1" stopColor={c.lo} /></linearGradient>
      <radialGradient id={`${id}g`}><stop offset="0" stopColor={c.eye} stopOpacity=".6" /><stop offset="1" stopColor={c.eye} stopOpacity="0" /></radialGradient>
      <linearGradient id={`${id}n`} x1="0" x2="1"><stop offset="0" stopColor="#59607A" /><stop offset=".5" stopColor="#2A3044" /><stop offset="1" stopColor="#161A28" /></linearGradient>
      <radialGradient id={`${id}k`} cx=".4" cy=".25" r=".9"><stop offset="0" stopColor={c.bg[0]} /><stop offset="1" stopColor={c.bg[1]} /></radialGradient>
    </defs>
  )
}

/** Head and shoulders, drawn in 160 x 190. */
function Bust({ id, side, mood }: { id: string; side: Side; mood: Mood }) {
  const c = LOOK[side]
  const eyes = mood === 'happy' ? <path d="M58 70q8-11 16 0M86 70q8-11 16 0" fill="none" stroke={c.eye} strokeWidth="5" strokeLinecap="round" />
    : mood === 'rest' ? <path d="M58 68q8 5 16 0M86 68q8 5 16 0" fill="none" stroke={c.eye} strokeWidth="4" strokeLinecap="round" />
      : mood === 'firm' ? <path d="M59 63l14 4M101 63l-14 4" stroke={c.eye} strokeWidth="6" strokeLinecap="round" />
        : <g fill={c.eye}><rect x="62" y="57" width="8.500" height="17" rx="4.250" /><rect x="89.500" y="57" width="8.500" height="17" rx="4.250" /></g>
  return (
    <>
      <path d="M8 192c0-42 20-58 46-65 10-3 42-3 52 0 26 7 46 23 46 65z" fill={`url(#${id}b)`} />
      <path d="M13 176c4-28 20-41 43-47" fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="3" strokeLinecap="round" />
      {side === 'worker'
        ? <g><path d="M45 131l9-3 6 64h-13zM115 131l-9-3-6 64h13z" fill="#FFE27A" /><path d="M47 131l3 61M113 131l-3 61" stroke="#fff" strokeOpacity=".6" strokeWidth="2" /></g>
        : <g><path d="M59 126l21 44 21-44z" fill="#FFF8EA" /><path d="M58 126l22 46-18-10-14-30zM102 126l-22 46 18-10 14-30z" fill={c.lo} fillOpacity=".55" /></g>}
      <path d="M64 100h32v22c0 8-7 13-16 13s-16-5-16-13z" fill={`url(#${id}n)`} />
      <g className="head">
        <ellipse cx="33" cy="68" rx="9" ry="16" fill={`url(#${id}b)`} /><ellipse cx="127" cy="68" rx="9" ry="16" fill={`url(#${id}b)`} />
        <path d="M80 18c32 0 47 19 47 47 0 31-17 49-47 49S33 96 33 65c0-28 15-47 47-47z" fill={`url(#${id}s)`} />
        <path d="M50 38c8-9 18-12 31-12" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
        <path d="M80 41c25 0 38 8 38 27S104 98 80 98 42 87 42 68s13-27 38-27z" fill={`url(#${id}v)`} /><path d="M80 41c25 0 38 8 38 27S104 98 80 98 42 87 42 68s13-27 38-27z" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.500" />
        <path d="M49 60c3-9 13-13 27-13-9 5-19 13-22 26-4-3-6-8-5-13z" fill="#fff" fillOpacity=".13" />
        <circle cx="66" cy="66" r="17" fill={`url(#${id}g)`} /><circle cx="94" cy="66" r="17" fill={`url(#${id}g)`} />
        <g className="eyes">{eyes}</g>
        {mood === 'talk' && <g className="voice" fill={c.eye}>{[70, 75.500, 81, 86.500].map((x, i) => <rect key={x} x={x} y="82" width="3" height="8" rx="1.500" style={{ animationDelay: `${i * 0.11}s` }} />)}</g>}
      </g>
    </>
  )
}

/** Round portrait, used everywhere the agent is named. */
export function AgentFace({ side, size = 48, mood = 'awake' }: { side: Side; size?: number; mood?: Mood }) {
  const id = useId()
  return (
    <svg className={`agent ${mood}`} viewBox="8 6 144 144" width={size} height={size} aria-hidden="true">
      <Paints id={id} side={side} /><rect x="8" y="6" width="144" height="144" fill={`url(#${id}k)`} /><Bust id={id} side={side} mood={mood} />
    </svg>
  )
}

/** Head, shoulders and one arm, for the stall. */
export function AgentFigure({ side, mood }: { side: Side; mood: Mood }) {
  const id = useId()
  return (
    <svg viewBox="0 0 160 190" aria-hidden="true"><Paints id={id} side={side} />
      <Bust id={id} side={side} mood={mood} />
      <g className="arm"><path d="M128 160h34" stroke={LOOK[side].lo} strokeWidth="23" strokeLinecap="round" /><path d="M128 158h33" stroke={LOOK[side].mid} strokeWidth="19" strokeLinecap="round" /><path d="M128 153h32" stroke={LOOK[side].hi} strokeOpacity=".7" strokeWidth="5" strokeLinecap="round" /><rect x="164" y="149" width="8" height="20" rx="3" fill="#2A3044" />
        <path d="M172 150c10-3 22-2 24 3 1 3-2 4-5 4 5 0 7 2 6 5s-4 3-6 3c1 3-1 5-5 5-6 1-11 0-14-2z" fill={`url(#${id}s)`} /><path d="M176 151c2-7 8-9 11-6 2 3-3 6-6 8z" fill="#E4E6EE" /></g>
    </svg>
  )
}
