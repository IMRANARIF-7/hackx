// Hand-authored pictures. Research on low-literacy screens found drawings are read better than abstract icons.
import akram from '../assets/people/akram.webp'
import naveed from '../assets/people/naveed.webp'
import yousaf from '../assets/people/yousaf.webp'
import bilal from '../assets/people/bilal.webp'
import sana from '../assets/people/sana.webp'
import hamid from '../assets/people/hamid.webp'
import woman from '../assets/people/woman.webp'
import man from '../assets/people/man.webp'
import thumb from '../assets/people/thumb.webp'
import { useId, type ReactNode } from 'react'
import type { Part } from '../when'
import type { Addon, SafetyNote, Trade } from '../backend/types'

const C = { brick: '#A5371B', deep: '#6E2110', yellow: '#FFC42E', sand: '#FFE08A', green: '#17804A', ink: '#2B1610', white: '#fff', steel: '#8FA3AD', pale: '#DCE6EA', wood: '#C98544', woodD: '#9A5F2A', wall: '#F3D9B8', skin: '#C68A5E' }

/** Small object for a trade, 64 x 64. */
const OBJ: Record<Trade, ReactNode> = {
  paint: <g>
    <path d="M44 20h8v12H32v8" fill="none" stroke={C.steel} strokeWidth="4" strokeLinejoin="round" />
    <rect x="9" y="11" width="37" height="18" rx="6" fill={C.brick} /><rect x="9" y="11" width="37" height="7" rx="3.5" fill="#C9553A" />
    <rect x="27" y="39" width="10" height="18" rx="4" fill={C.wood} /><rect x="27" y="39" width="10" height="5" rx="2" fill={C.woodD} />
  </g>,
  tap: <g>
    <rect x="6" y="22" width="10" height="20" rx="3" fill={C.steel} />
    <path d="M14 26h26c9 0 14 6 14 14v4H42v-3c0-3-2-4-4-4H14z" fill="#B4C4CC" /><path d="M14 26h26c5 0 9 2 11 5H14z" fill={C.pale} />
    <rect x="27" y="14" width="6" height="12" fill={C.steel} /><rect x="18" y="9" width="24" height="7" rx="3.5" fill={C.brick} />
    <path d="M48 48c3 4 5 6 5 8.500a5 5 0 0 1-10 0c0-2.500 2-4.500 5-8.500z" fill="#3E9BD1" />
  </g>,
  electric: <g>
    <path d="M32 6c-11 0-18 8-18 18 0 7 4 11 7 15 1 2 2 4 2 6h18c0-2 1-4 2-6 3-4 7-8 7-15 0-10-7-18-18-18z" fill={C.yellow} />
    <path d="M22 14c-3 3-4 7-3 11" fill="none" stroke="#fff" strokeWidth="3.500" strokeLinecap="round" />
    <path d="M34 17l-8 12h6l-2 10 9-13h-6z" fill={C.brick} /><rect x="23" y="46" width="18" height="5" rx="2.500" fill={C.steel} /><rect x="25" y="53" width="14" height="5" rx="2.500" fill={C.steel} />
  </g>,
  labour: <g>
    <path d="M8 22h38l-7 20H17z" fill={C.brick} /><path d="M8 22h38l-1.500 5h-35z" fill="#C9553A" />
    <path d="M14 22c2-8 8-11 14-11s11 4 13 11z" fill={C.wood} /><path d="M39 40l18-5" stroke={C.woodD} strokeWidth="4" strokeLinecap="round" />
    <path d="M34 42l6 13" stroke={C.steel} strokeWidth="4" strokeLinecap="round" /><circle cx="20" cy="50" r="8" fill={C.ink} /><circle cx="20" cy="50" r="3" fill={C.pale} />
  </g>,
  brick: <g>
    <rect x="6" y="40" width="24" height="14" rx="2.500" fill={C.brick} /><rect x="33" y="40" width="25" height="14" rx="2.500" fill="#C9553A" /><rect x="19" y="23" width="25" height="14" rx="2.500" fill={C.brick} />
    <path d="M40 20l16-13 3 15z" fill={C.pale} stroke={C.steel} strokeWidth="1.500" /><path d="M40 20l-9 1" stroke={C.woodD} strokeWidth="5" strokeLinecap="round" />
  </g>,
  wood: <g>
    <rect x="28" y="20" width="8" height="38" rx="3.500" fill={C.wood} /><rect x="28" y="20" width="8" height="8" fill={C.woodD} />
    <path d="M14 10h27c7 0 11 4 13 10-5-3-9-3-13-3v5H14z" fill={C.steel} /><path d="M14 10h27c4 0 7 1 9 4H14z" fill="#B4C4CC" />
  </g>,
}

export function TradePic({ trade, size = 48 }: { trade: Trade; size?: number }) {
  return <svg className="pic" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">{OBJ[trade]}</svg>
}

const Ladder = ({ x, y, h = 150 }: { x: number; y: number; h?: number }) => (
  <g stroke={C.woodD} strokeWidth="6" strokeLinecap="round"><path d={`M${x} ${y + h}L${x + 22} ${y}M${x + 40} ${y + h}L${x + 50} ${y}`} />
    {[0.2, 0.42, 0.64, 0.86].map(k => <path key={k} strokeWidth="5" d={`M${x + 22 - 22 * k} ${y + h * k}H${x + 50 - 10 * k}`} />)}</g>
)

/** The place that needs work, 360 x 220. Used as the job picture and as sample photos. */
const SCENE: Record<Trade, ReactNode> = {
  paint: <g>
    <rect width="360" height="220" fill="#F2C879" /><rect y="184" width="360" height="36" fill="#8C4A2B" /><rect y="178" width="360" height="8" fill="#FFF3DC" />
    <path d="M96 0c-6 28 10 38 2 58-7 18 12 28 26 44 12 14 34 6 44 20 12 16 40 10 46-8 5-15 24-18 22-40-2-18 12-30 6-46-3-9 2-20 0-28z" fill="#D9A55A" />
    <path d="M122 0c-4 20 6 30 3 44-4 16 16 22 28 34 12 11 36 6 40-10 4-14 18-20 14-36-3-12 2-22 1-32z" fill="#B98543" />
    <path d="M140 22l12 10-6 10 14 6M182 16l-8 14 10 8" fill="none" stroke="#7D5526" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M150 106l10 4-3 9-10-3zM176 122l8 1-1 8-8-1z" fill="#FFF3DC" />
    <Ladder x={268} y={24} h={162} />
    <path d="M36 146h52l-6 46H42z" fill={C.brick} /><ellipse cx="62" cy="146" rx="26" ry="7" fill="#fff" /><path d="M36 146c4-26 48-26 52 0" fill="none" stroke={C.ink} strokeWidth="3" />
  </g>,
  tap: <g>
    <rect width="360" height="220" fill="#BFE0E2" />
    <g stroke="#A6CFD2" strokeWidth="3">{[45, 90, 135].map(y => <path key={y} d={`M0 ${y}H360`} />)}{[60, 120, 180, 240, 300].map(x => <path key={x} d={`M${x} 0V150`} />)}</g>
    <path d="M168 30h24v26h-24z" fill={C.steel} /><rect x="146" y="20" width="68" height="16" rx="8" fill={C.brick} />
    <path d="M112 52h92c32 0 46 16 46 42v8h-32v-6c0-9-5-13-14-13h-92z" fill="#93A8B2" /><path d="M112 52h92c18 0 31 5 39 14H112z" fill="#CFDCE1" /><rect x="100" y="44" width="18" height="48" rx="5" fill="#768C97" />
    <g fill="#2F8DC4"><path d="M234 106c6 9 10 13 10 19a10 10 0 0 1-20 0c0-6 4-10 10-19z" /><path d="M130 88c4 7 7 10 7 14a7 7 0 0 1-14 0c0-4 3-7 7-14z" /></g>
    <path d="M58 150h244c0 34-26 52-62 52H120c-36 0-62-18-62-52z" fill="#fff" /><rect x="46" y="142" width="268" height="16" rx="8" fill="#F4F8F9" /><ellipse cx="234" cy="150" rx="38" ry="5" fill="#8CC6E4" />
    <path d="M0 212h360v8H0z" fill="#7FB0B4" />
  </g>,
  electric: <g>
    <rect width="360" height="220" fill="#F7E3BD" /><rect y="190" width="360" height="30" fill="#B06B3C" />
    <path d="M180 0v44" stroke={C.ink} strokeWidth="4" /><rect x="128" y="44" width="104" height="112" rx="14" fill="#fff" /><rect x="128" y="146" width="104" height="10" rx="5" fill="#E2D7C2" />
    <rect x="144" y="60" width="32" height="46" rx="7" fill="#EFE7D8" /><rect x="149" y="65" width="22" height="18" rx="4" fill="#CBBFA9" /><rect x="184" y="60" width="32" height="46" rx="7" fill="#4A3A30" /><path d="M184 60h32l-8 20 6 12-14 14-10-16 4-12z" fill="#2B1610" />
    <circle cx="160" cy="128" r="5" fill={C.ink} /><circle cx="176" cy="128" r="5" fill={C.ink} />
    <g fill={C.yellow} stroke={C.brick} strokeWidth="3" strokeLinejoin="round"><path d="M228 40l-14 24h13l-6 20 24-28h-14l8-16z" /></g>
    <g stroke={C.brick} strokeWidth="4" strokeLinecap="round"><path d="M250 74l16 6M246 34l12-10M238 96l10 12" /></g>
    <path d="M212 110c30 16 40 34 78 26" fill="none" stroke={C.ink} strokeWidth="5" /><path d="M290 136l14-4M290 137l13 5" stroke="#D27A2A" strokeWidth="3" strokeLinecap="round" />
    <path d="M44 90h34v100H44z" fill="#fff" opacity=".5" />
  </g>,
  labour: <g>
    <rect width="360" height="220" fill="#A9D3E6" /><rect y="150" width="360" height="70" fill="#D8AE74" /><circle cx="306" cy="44" r="20" fill={C.yellow} />
    <path d="M0 150V92h70v58M70 150v-38h54v38" fill="#E9C9A0" /><path d="M14 106h16v18H14zM42 106h16v18H42z" fill="#A66B42" />
    <path d="M108 196c18-60 52-84 84-84s72 26 88 84z" fill="#C2935A" /><path d="M150 196c10-40 30-62 50-70 18 10 38 34 46 70z" fill="#B0804A" />
    {[0, 1, 2].map(r => [0, 1, 2, 3].slice(r).map(c => <rect key={`${r}${c}`} x={14 + c * 28 - r * 14} y={178 - r * 18} width="26" height="16" rx="2.500" fill={(r + c) % 2 ? '#C9553A' : C.brick} />))}
    <path d="M286 196l24-86" stroke={C.woodD} strokeWidth="7" strokeLinecap="round" /><path d="M276 184l24 6-8 26c-14 0-22-8-22-14z" fill={C.steel} /><rect x="300" y="98" width="24" height="9" rx="4.500" transform="rotate(16 312 102)" fill={C.ink} />
  </g>,
  brick: <g>
    <rect width="360" height="220" fill="#A9D3E6" /><rect y="186" width="360" height="34" fill="#C79C62" />
    {[0, 1, 2, 3, 4, 5].map(r => Array.from({ length: 7 }, (_, c) => {
      const x = c * 54 - (r % 2 ? 27 : 0); const y = 168 - r * 24
      if ((r === 5 && c > 2) || (r === 4 && c > 4) || (r === 3 && c === 6) || (r >= 4 && c === 2)) return null
      return <rect key={`${r}${c}`} x={x} y={y} width="51" height="21" rx="2" fill={(r * 3 + c) % 3 ? C.brick : '#C9553A'} />
    }))}
    <path d="M196 98l-10 24 16 14-12 26 8 24" fill="none" stroke={C.ink} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
    <g fill={C.brick}><rect x="262" y="194" width="36" height="16" rx="2" transform="rotate(-9 280 202)" /><rect x="306" y="198" width="36" height="16" rx="2" fill="#C9553A" /></g>
    <path d="M226 60l44-26 6 40z" fill={C.pale} stroke={C.steel} strokeWidth="2" /><path d="M226 60l-22 4" stroke={C.woodD} strokeWidth="9" strokeLinecap="round" />
  </g>,
  wood: <g>
    <rect width="360" height="220" fill="#F6DDB4" /><rect y="190" width="360" height="30" fill="#A66B42" /><rect x="96" y="14" width="136" height="178" fill="#5B2F1A" />
    <g transform="rotate(5 210 192)"><rect x="112" y="22" width="116" height="168" rx="3" fill={C.wood} /><rect x="126" y="38" width="88" height="56" rx="3" fill={C.woodD} /><rect x="126" y="110" width="88" height="62" rx="3" fill={C.woodD} /><circle cx="122" cy="104" r="6" fill={C.yellow} /></g>
    <g fill={C.steel}><rect x="222" y="40" width="16" height="24" rx="3" transform="rotate(24 230 52)" /><rect x="224" y="150" width="14" height="24" rx="3" /></g>
    <path d="M286 190v-62" stroke={C.wood} strokeWidth="11" strokeLinecap="round" /><path d="M262 108h34c11 0 18 6 21 15-8-4-13-4-21-3v7h-34z" fill={C.steel} />
    <g stroke={C.steel} strokeWidth="3" strokeLinecap="round"><path d="M40 200l12-5M62 202l10 3M30 206l6 2" /></g>
  </g>,
}
export function Scene({ trade, photo, className = '' }: { trade: Trade; photo?: string; className?: string }) {
  if (photo) return <img className={`scene ${className}`} src={photo} alt="" />
  return <svg className={`scene ${className}`} viewBox="0 0 360 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{SCENE[trade]}</svg>
}

/** 3D avatars. look 0-3 are workers, 4-7 are customers. Swap the files in src/assets/people. */
const LOOKS = [
  { src: akram, bg: '#FFD467' }, { src: naveed, bg: '#CFE6D6' }, { src: yousaf, bg: '#F6CDBD' }, { src: bilal, bg: '#CBE3EE' },
  { src: sana, bg: '#FFD467', bust: true }, { src: hamid, bg: '#CBE3EE' }, { src: woman, bg: '#F9D8CB', bust: true }, { src: man, bg: '#E3EED2' },
]
export function Face({ look, size = 48 }: { look: number; size?: number }) {
  const l = LOOKS[look]; const wave = look === 0 && size >= 60; const id = useId()
  return (
    <svg className="face" viewBox="0 0 80 80" width={size} height={size} aria-hidden="true">
      <circle cx="40" cy="40" r="40" fill={l.bg} />
      <clipPath id={id}><circle cx="40" cy="40" r="40" /></clipPath>
      <image href={l.src} {...(l.bust ? { x: -13, y: 3, width: 106, height: 106 } : { x: 2, y: 4, width: 76, height: 76 })} clipPath={`url(#${id})`} />
      {wave && <image href={thumb} x="52" y="48" width="34" height="34" />}
    </svg>
  )
}

export { AgentFace } from './Avatar'

export function AddonPic({ a, size = 36 }: { a: Addon | SafetyNote; size?: number }) {
  const g: Record<string, ReactNode> = {
    ladder: <g stroke={C.woodD} strokeWidth="4" strokeLinecap="round"><path d="M12 44L18 4M36 44L30 4M17 13h14M15.500 22h17M14 31h20M12.500 40h23" /></g>,
    tools: <g><path d="M16 16v-5c0-3 2-5 5-5h6c3 0 5 2 5 5v5" fill="none" stroke={C.ink} strokeWidth="4" /><rect x="4" y="16" width="40" height="26" rx="5" fill={C.brick} /><rect x="4" y="26" width="40" height="4" fill={C.deep} /><rect x="19" y="23" width="10" height="10" rx="2" fill={C.yellow} /></g>,
    heavy: <g><path d="M14 16c0-13 20-13 20 0" fill="none" stroke={C.ink} strokeWidth="5" /><path d="M10 16h28l6 28H4z" fill="#6A7B84" /><path d="M18 26v10M18 31h6M24 26v10M30 28v8" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></g>,
    rubbish: <g><path d="M4 42c4-16 12-24 20-24s17 9 20 24z" fill="#B0804A" /><rect x="9" y="30" width="13" height="8" rx="1.500" fill={C.brick} transform="rotate(-12 15 34)" /><rect x="25" y="26" width="13" height="8" rx="1.500" fill="#C9553A" transform="rotate(18 31 30)" /><rect x="18" y="36" width="12" height="7" rx="1.500" fill="#DCE6EA" /></g>,
    power: <g><circle cx="24" cy="24" r="20" fill={C.yellow} /><path d="M26 8L13 27h9l-3 13 15-20h-9z" fill={C.ink} /></g>,
    water: <path d="M24 4c9 13 14 19 14 26a14 14 0 0 1-28 0c0-7 5-13 14-26z" fill="#2F8DC4" />,
    dust: <g><ellipse cx="24" cy="22" rx="16" ry="18" fill={C.skin} /><circle cx="18" cy="19" r="2" fill={C.ink} /><circle cx="30" cy="19" r="2" fill={C.ink} /><path d="M8 24c10 4 22 4 32 0-1 11-7 17-16 17S9 35 8 24z" fill="#fff" stroke="#A9C3CC" strokeWidth="2" /></g>,
  }
  return <svg className="pic" viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">{g[a]}</svg>
}

export function SlotPic({ slot, size = 44 }: { slot: Part; size?: number }) {
  return (
    <svg className="pic" viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <clipPath id={`sl${slot}`}><rect width="48" height="48" rx="14" /></clipPath>
      <g clipPath={`url(#sl${slot})`}>
        <rect width="48" height="48" fill={slot === 'morning' ? '#CBE7F2' : slot === 'noon' ? '#8CCBE6' : slot === 'night' ? '#2B3A67' : '#E98A5B'} />
        <circle cx="24" cy={slot === 'noon' || slot === 'night' ? 17 : slot === 'morning' ? 31 : 33} r={slot === 'noon' ? 9 : 10} fill={slot === 'evening' ? '#FFD35C' : slot === 'night' ? '#F4EFD9' : C.yellow} />{slot === 'night' && <circle cx="28" cy="14" r="8.5" fill="#2B3A67" />}
        <path d="M0 48V34h12v-5h10v5h12v-3h14v17z" fill={slot === 'evening' || slot === 'night' ? C.deep : '#C27A4B'} />
      </g>
    </svg>
  )
}

/** The mark: a day ring with its gap being filled. */
export function Mark({ size = 56 }: { size?: number }) {
  return (
    <svg className="mark" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <rect width="64" height="64" rx="19" fill={C.yellow} />
      <path d="M40.500 15.900A18.200 18.200 0 1 0 50.100 30.400" fill="none" stroke={C.brick} strokeWidth="8.500" strokeLinecap="round" />
      <circle cx="48.500" cy="19.500" r="5.600" fill={C.green} />
    </svg>
  )
}

/** Pictures for news that is not about one job's scene. 360 x 220, like Scene. */
export function NewsArt({ kind, look = 0 }: { kind: 'money' | 'low' | 'night' | 'stars' | 'person'; look?: number }) {
  const note = (x: number, y: number, r: number, c = C.green) => <g transform={`translate(${x} ${y}) rotate(${r})`}><rect width="130" height="70" rx="7" fill={c} /><rect x="7" y="7" width="116" height="56" rx="4" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2.500" /><circle cx="65" cy="35" r="17" fill="#fff" fillOpacity=".9" /><path d="M20 35h12M98 35h12" stroke="#fff" strokeWidth="5" strokeLinecap="round" /></g>
  const coin = (x: number, y: number) => <g key={`${x}${y}`}><ellipse cx={x} cy={y + 5} rx="21" ry="9" fill="#C98A10" /><ellipse cx={x} cy={y} rx="21" ry="9" fill={C.yellow} /><ellipse cx={x} cy={y} rx="13" ry="5" fill="none" stroke="#C98A10" strokeWidth="2" /></g>
  const star = (x: number, y: number, k: number) => <path key={x} transform={`translate(${x} ${y}) scale(${k})`} d="M0-20l6 13 14 2-10 10 2.500 14L0 12l-12.500 7L-10 5-20-5l14-2z" fill={C.brick} stroke={C.brick} strokeWidth="4" strokeLinejoin="round" />
  return (
    <svg className={`scene ${kind === 'night' ? 'dim' : ''}`} viewBox="0 0 360 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {kind === 'money' && <g><rect width="360" height="220" fill="#CDE7D6" /><path d="M0 168h360v52H0z" fill="#A9D3B8" />{note(118, 58, -14, '#0E5A33')}{note(126, 74, -4)}{note(130, 92, 6, '#23975B')}{[178, 170, 162].map(y => coin(82, y))}{[180, 172].map(y => coin(290, y))}</g>}
      {kind === 'low' && <g><rect width="360" height="220" fill="#F6CDBD" /><path d="M0 168h360v52H0z" fill="#E9AE98" />{note(48, 98, -10)}{coin(82, 182)}<path d="M252 34c22 14 42 18 62 18 0 66-16 108-62 132-46-24-62-66-62-132 20 0 40-4 62-18z" fill={C.brick} /><path d="M252 50c17 10 32 14 47 15-1 52-14 83-47 103z" fill="#C9553A" /><path d="M228 88l48 48M276 88l-48 48" stroke="#fff" strokeWidth="13" strokeLinecap="round" /></g>}
      {kind === 'night' && <g><rect width="360" height="220" fill="#3B1A2A" /><circle cx="286" cy="52" r="24" fill="#FFE08A" /><circle cx="296" cy="45" r="21" fill="#3B1A2A" />{[[60, 40], [120, 66], [206, 34], [330, 104], [160, 26]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.500" fill="#FFE08A" />)}<path d="M0 220v-92l44-24 44 24v92zM238 220v-72h122v72z" fill="#261019" /><path d="M260 166h22v24h-22zM310 166h22v24h-22z" fill="#4C2436" /><path d="M0 196h360v24H0z" fill="#1B0A12" /><path d="M156 80l-44 116h118L176 80z" fill={C.yellow} opacity=".28" /><path d="M166 196V74h28" fill="none" stroke="#8A6A75" strokeWidth="6" strokeLinecap="round" /><path d="M150 74h40l-8 12h-24z" fill={C.yellow} /></g>}
      {kind === 'stars' && <g><rect width="360" height="220" fill={C.yellow} /><path d="M0 160c80-26 280-26 360 0v60H0z" fill="#F7B21C" />{star(76, 112, 1)}{star(126, 88, 1.250)}{star(180, 78, 1.600)}{star(234, 88, 1.250)}{star(284, 112, 1)}<path d="M120 160h120M140 178h80" stroke="#fff" strokeWidth="9" strokeLinecap="round" /></g>}
      {kind === 'person' && <g><rect width="360" height="220" fill="#F2C879" /><path d="M0 220V96h76v124zM284 220V96h76v124z" fill="#C9553A" /><path d="M14 118h20v28H14zM44 118h20v28H44zM298 118h20v28h-20zM328 118h20v28h-20z" fill="#FFE8BB" /><path d="M0 90h80v8H0zM280 90h80v8h-80z" fill={C.deep} /><g transform="translate(92 36)"><Face look={look} size={184} /></g></g>}
    </svg>
  )
}
