// The backdrop: a Lahore neighbourhood with the old city behind it. Morning for the worker, evening for the customer, night on the start screen.
import type { ReactNode } from 'react'

interface Pal { sky: string; orb: string; far: string; farD: string; walls: string[]; shade: string; trim: string; win: string; door: string; tree: string; treeD: string; trunk: string; wire: string; cloth: string[]; ground: string; tank: string }
// the home screens: softer, so the work stands out and not the background
const SOFT_DAY: Pal = { sky: '#FFE7A8', orb: '#FFF6DC', far: '#FBDB8E', farD: '#F5CF78', walls: ['#FFF8E6', '#EBA88F', '#FBE8C4', '#E09A80', '#FFEFCF'], shade: '#B5674C', trim: '#C9775C', win: '#B07A5E', door: '#A3654B', tree: '#A5C287', treeD: '#8DB06E', trunk: '#A98260', wire: '#C9A067', cloth: ['#fff', '#D98A72', '#86B5C6', '#fff'], ground: '#EBC480', tank: '#89A9B8' }
const SOFT_EVENING: Pal = { ...SOFT_DAY, sky: '#F6CFBD', orb: '#FFF0D2', far: '#EFBEA8', farD: '#E8B09A', walls: ['#FBE4D8', '#D98F76', '#F9D9C6', '#CF8067', '#FCEBDD'], shade: '#9C4C34', trim: '#B9624A', win: '#FFE2A0', door: '#96503B', wire: '#BC7C66', cloth: ['#fff', '#FFDF9B', '#A9C6C9', '#fff'], ground: '#DB9C84' }
const DUSK: Pal = { sky: '#A5371B', orb: '#FFD36A', far: '#96301A', farD: '#8A2915', walls: ['#7C2A1A', '#5E1B10', '#8E3A22', '#6C2214', '#7A2F1E'], shade: '#2B0E08', trim: '#4A150C', win: '#FFC95A', door: '#3A1009', tree: '#54301C', treeD: '#422314', trunk: '#2E150C', wire: '#4A150C', cloth: ['#E7B8A4', '#FFC95A', '#C98A74', '#E7B8A4'], ground: '#4A150C', tank: '#3A1009' }

const dome = (cx: number, b: number, w: number, h: number) => `M${cx - w / 2} ${b}C${cx - w * .66} ${b - h * .52} ${cx - w * .16} ${b - h * .72} ${cx} ${b - h}C${cx + w * .16} ${b - h * .72} ${cx + w * .66} ${b - h * .52} ${cx + w / 2} ${b}z`
const Minaret = ({ x, b, h, c, d }: { x: number; b: number; h: number; c: string; d: string }) => <g fill={c}><path d={`M${x - 4} ${b}l1-${h}h6l1 ${h}z`} /><path fill={d} d={`M${x - 6} ${b - h}h12v3h-12zM${x - 5.5} ${b - h * .58}h11v2.500h-11z`} /><path d={`M${x - 3} ${b - h}v-6h6v6z`} /><path d={dome(x, b - h - 6, 8, 9)} /></g>

function House({ x, w, h, i, p, base = 170, roof, cols = 2, rows = 2 }: { x: number; w: number; h: number; i: number; p: Pal; base?: number; roof?: ReactNode; cols?: number; rows?: number }) {
  const y = base - h; const gap = w / cols; const ww = Math.min(9, gap * .46)
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={p.walls[i]} /><rect x={x + w * .84} y={y} width={w * .16} height={h} fill={p.shade} opacity=".14" />
      <rect x={x - 2} y={y - 4} width={w + 4} height="5" rx="1" fill={p.trim} />
      {Array.from({ length: Math.floor(w / 5) }, (_, k) => <rect key={k} x={x + 1 + k * 5} y={y - 9} width="2" height="5" fill={p.trim} />)}<rect x={x - 1} y={y - 11} width={w + 2} height="2" fill={p.trim} />
      {Array.from({ length: rows * cols }, (_, k) => {
        const cx = x + gap * (k % cols + .5) - (w * .05); const wy = y + 9 + Math.floor(k / cols) * 21
        return <g key={k}><path d={`M${cx - ww / 2} ${wy + 12}v-8a${ww / 2} ${ww / 2} 0 0 1 ${ww} 0v8z`} fill={p.win} opacity={(k * 7 + i) % 5 === 3 ? .55 : 1} /><path d={`M${cx} ${wy}v12M${cx - ww / 2} ${wy + 6}h${ww}`} stroke={p.trim} strokeWidth=".9" /><rect x={cx - ww / 2 - 1.500} y={wy + 12} width={ww + 3} height="2" fill={p.trim} /></g>
      })}
      {roof}
    </g>
  )
}
const Tree = ({ x, y, s, p }: { x: number; y: number; s: number; p: Pal }) => <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-2.500 0l1-22h3l1 22z" fill={p.trunk} /><path d="M0-14L-8-24M0-12L8-22" stroke={p.trunk} strokeWidth="2" /><path d="M-22-26c-4-9 3-16 10-15 1-9 13-13 19-6 9-2 16 6 13 13 6 6 1 15-7 14-5 6-14 5-17 1-7 4-17 1-18-7z" fill={p.treeD} /><path d="M-18-30c-2-7 4-11 9-10 2-7 11-9 16-4 6-1 11 4 9 9-6-3-10 0-12 4-5-3-9-1-11 3-4-3-8-3-11-2z" fill={p.tree} /></g>
const Tank = ({ x, y, p }: { x: number; y: number; p: Pal }) => <g><path d={`M${x + 2} ${y}v-6M${x + 12} ${y}v-6`} stroke={p.trim} strokeWidth="2" /><rect x={x} y={y - 18} width="14" height="13" rx="2.500" fill={p.tank} /><rect x={x + 4} y={y - 20.500} width="6" height="3" rx="1" fill={p.tank} /><path d={`M${x} ${y - 13.500}h14M${x} ${y - 10}h14`} stroke="#fff" strokeOpacity=".25" /></g>
const Washing = ({ x, y, w, p }: { x: number; y: number; w: number; p: Pal }) => <g><path d={`M${x} ${y}v-17M${x + w} ${y}v-17`} stroke={p.trim} strokeWidth="1.600" /><path d={`M${x} ${y - 16}q${w / 2} 5 ${w} 0`} stroke={p.wire} fill="none" />{p.cloth.map((c, k) => <path key={k} d={`M${x + 4 + k * (w - 6) / 4} ${y - 13.500}h6l${k % 2 ? 1 : -1} ${8 + k % 3}h-5z`} fill={c} />)}</g>

export function Lahore({ time }: { time: 'morning' | 'evening' | 'night' }) {
  const p = time === 'morning' ? SOFT_DAY : time === 'evening' ? SOFT_EVENING : DUSK
  return (
    <svg className="lahore" viewBox="0 0 390 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <circle cx="318" cy={time === 'night' ? 60 : 74} r={time === 'night' ? 15 : 27} fill={p.orb} />
      {/* the old city: Badshahi mosque and Minar-e-Pakistan */}
      <g fill={p.far}><path d={dome(150, 104, 40, 44)} /><path d={dome(116, 108, 27, 30)} /><path d={dome(184, 108, 27, 30)} /><rect x="92" y="103" width="116" height="60" /><path fill={p.farD} d="M137 163v-36c0-9 7-14 13-17 6 3 13 8 13 17v36zM103 163v-27c0-5 4-8 8-10 4 2 8 5 8 10v27zM181 163v-27c0-5 4-8 8-10 4 2 8 5 8 10v27z" /><path d="M149.200 62h1.600v-9h-1.600z" /></g>
      <Minaret x={84} b={163} h={92} c={p.far} d={p.farD} /><Minaret x={216} b={163} h={92} c={p.far} d={p.farD} />
      <g fill={p.far}><path d="M258 163l7-78h8l7 78z" /><path d="M240 163c2-14 12-20 20-24h18c8 4 18 10 20 24z" /><path fill={p.farD} d="M261 92h16v4h-16zM259 112h20v4h-20zM263.500 82h11v4h-11z" /><path d={dome(269, 83, 10, 12)} /></g>
      <g fill="none" stroke={p.farD} strokeWidth="1.600" strokeLinecap="round"><path d="M40 62q4-4 7 0q4-4 7 0M60 74q3-3 5 0q3-3 5 0M232 58q3-3 5 0q3-3 5 0" /></g>
      {/* the street */}
      <House x={-6} w={42} h={54} i={0} p={p} roof={<Tank x={4} y={105} p={p} />} />
      <Tree x={46} y={172} s={.95} p={p} />
      <House x={58} w={50} h={40} i={1} p={p} cols={3} rows={1} roof={<Washing x={64} y={119} w={38} p={p} />} />
      <House x={110} w={36} h={60} i={2} p={p} />
      <House x={148} w={52} h={44} i={3} p={p} cols={3} roof={<Tank x={180} y={115} p={p} />} />
      <Tree x={210} y={172} s={1.150} p={p} />
      <House x={226} w={40} h={50} i={4} p={p} />
      <House x={268} w={54} h={38} i={1} p={p} cols={3} rows={1} roof={<Washing x={276} y={121} w={38} p={p} />} />
      <House x={324} w={38} h={62} i={0} p={p} roof={<Tank x={336} y={97} p={p} />} />
      <Tree x={372} y={172} s={1.050} p={p} />
      <g stroke={p.wire} fill="none"><path strokeWidth="2.200" d="M212 170V96M205 101h14" /><path strokeWidth=".9" d="M-4 112Q100 128 206 101M218 101Q300 126 394 104" /></g>
      <rect y="164" width="390" height="6" fill={p.ground} />
    </svg>
  )
}
