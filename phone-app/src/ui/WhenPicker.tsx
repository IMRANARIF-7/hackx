// Any day, any minute. A month calendar and a phone-style time wheel.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useT } from '../phone'
import { addDays, dateName, dayStart, monthName, sameDay, weekdays } from '../when'
import { CaretRight } from './icons'

export function WhenPicker({ value, now, onChange }: { value: number; now: number; onChange: (at: number) => void }) {
  const t = useT()
  const cur = useRef(value); cur.current = value // two wheels can settle at the same moment
  const change = (f: (d: Date) => void) => { const d = new Date(cur.current); f(d); cur.current = d.getTime(); onChange(cur.current) }
  const d = new Date(value); const h = d.getHours()
  return (
    <>
      <Month value={value} now={now} onPick={day => change(x => { const p = new Date(day); x.setFullYear(p.getFullYear(), p.getMonth(), p.getDate()) })} />
      <div className="wheels" role="group" aria-label={t('what_time')} dir="ltr">
        <Wheel label={t('hour')} items={HOURS} at={(h + 11) % 12} onPick={i => change(x => x.setHours(((i + 1) % 12) + (x.getHours() >= 12 ? 12 : 0)))} />
        <b>:</b>
        <Wheel label={t('minute')} items={MINUTES} at={d.getMinutes()} onPick={i => change(x => x.setMinutes(i))} />
        <Wheel label="AM / PM" items={HALVES} at={h >= 12 ? 1 : 0} onPick={i => change(x => x.setHours((x.getHours() % 12) + i * 12))} />
      </div>
    </>
  )
}
const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1))
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))
const HALVES = ['AM', 'PM']

/** `jobsOn` puts a dot on a day for every job, and keeps past days with work open. */
export function Month({ value, now, onPick, jobsOn }: { value: number; now: number; onPick: (day: number) => void; jobsOn?: (day: number) => number }) {
  const t = useT()
  const first = (at: number) => { const d = new Date(dayStart(at)); return d.setDate(1) }
  const [m, setM] = useState(() => first(value))
  const move = (n: number) => { const d = new Date(m); setM(d.setMonth(d.getMonth() + n)) }
  const lead = (new Date(m).getDay() + 6) % 7
  const count = new Date(new Date(m).getFullYear(), new Date(m).getMonth() + 1, 0).getDate()
  return (
    <div className="cal">
      <div className="calhead">
        <button type="button" aria-label={t('month_before')} disabled={m <= first(now)} onClick={() => move(-1)}><CaretRight className="flip" /></button>
        <strong aria-live="polite">{monthName(t, m)} {new Date(m).getFullYear()}</strong>
        <button type="button" aria-label={t('month_after')} onClick={() => move(1)}><CaretRight className="flip" /></button>
      </div>
      <div className="calgrid">
        {weekdays(t).map(x => <small key={x}>{x}</small>)}
        {Array.from({ length: count }, (_, i) => {
          const day = addDays(m, i); const n = jobsOn?.(day) ?? 0
          return <button type="button" key={i} style={i ? undefined : { gridColumnStart: lead + 1 }} disabled={day < dayStart(now) && !n} aria-pressed={sameDay(day, value)} aria-label={n ? `${dateName(t, day)}, ${t(n === 1 ? 'job_1' : 'jobs_n', { n })}` : dateName(t, day)} className={sameDay(day, now) ? 'today' : ''} onClick={() => onPick(day)}>{i + 1}{n > 0 && <span className="daydots">{Array.from({ length: Math.min(n, 3) }, (_, k) => <i key={k} />)}</span>}</button>
        })}
      </div>
    </div>
  )
}

const ROW = 44
function Wheel({ items, at, onPick, label }: { items: string[]; at: number; onPick: (i: number) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null); const timer = useRef(0); const drag = useRef<{ y: number; top: number; moved: boolean } | null>(null)
  const pick = useRef(onPick); pick.current = onPick
  const now = useRef(at); now.current = at
  const slide = (i: number, smooth = true) => ref.current!.scrollTo({ top: i * ROW, behavior: smooth ? 'smooth' : 'instant' })
  useLayoutEffect(() => { if (Math.round(ref.current!.scrollTop / ROW) !== at) slide(at, false) }, [at])
  useLayoutEffect(() => () => clearTimeout(timer.current), [])
  const settle = () => {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (drag.current || !ref.current?.offsetParent) return
      const i = Math.max(0, Math.min(items.length - 1, Math.round(ref.current.scrollTop / ROW)))
      if (i !== now.current) pick.current(i)
    }, 110)
  }
  const go = (i: number) => { const x = Math.max(0, Math.min(items.length - 1, i)); if (x !== now.current) pick.current(x); slide(x) }
  // a mouse can drag it too, like a thumb
  const down = (e: PointerEvent) => { if (e.pointerType === 'mouse') drag.current = { y: e.clientY, top: ref.current!.scrollTop, moved: false } }
  const move = (e: PointerEvent) => {
    const g = drag.current; if (!g) return
    const dy = e.clientY - g.y
    if (!g.moved && Math.abs(dy) < 5) return
    if (!g.moved) { g.moved = true; ref.current!.setPointerCapture(e.pointerId); ref.current!.classList.add('dragging') }
    ref.current!.scrollTop = g.top - dy
  }
  const up = () => { const g = drag.current; drag.current = null; if (g?.moved) { ref.current!.classList.remove('dragging'); go(Math.round(ref.current!.scrollTop / ROW)) } }
  const key = (e: KeyboardEvent) => { const n = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (n) { e.preventDefault(); go(now.current + n) } }
  return (
    <div ref={ref} className="wheel" role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={at} aria-valuetext={items[at]} onScroll={settle} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      {items.map((x, i) => <span key={x} className={i === at ? 'on' : ''} onClick={() => go(i)}>{x}</span>)}
    </div>
  )
}
