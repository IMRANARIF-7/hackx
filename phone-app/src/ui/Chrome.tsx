import { useEffect, useReducer, useRef } from 'react'
import { useBackend } from '../phone'
import { nowOf, wallClock } from '../when'

/** Is the colour at this point dark? Looks through the stack of elements for the first real background. */
function darkAt(x: number, y: number, phone: Element, minWidth: number): boolean {
  for (const el of document.elementsFromPoint(x, y)) {
    if (!phone.contains(el)) break
    if (el.matches('svg.scene')) return el.classList.contains('dim')
    if (!(el instanceof HTMLElement) || el.offsetWidth < minWidth) continue // small pills and pictures passing by do not count
    const s = getComputedStyle(el)
    const colours = `${s.backgroundImage === 'none' ? '' : s.backgroundImage} ${s.backgroundColor}`.match(/rgba?\([^)]+\)/g) ?? []
    const solid = colours.map(c => c.match(/[\d.]+/g)!.map(Number)).filter(c => (c[3] ?? 1) > 0.5)
    if (!solid.length) continue
    const use = s.backgroundImage !== 'none' && solid.length > 1 ? solid.slice(0, -1) : solid
    return use.reduce((a, [r, g, b]) => a + (0.299 * r + 0.587 * g + 0.114 * b), 0) / use.length < 140
  }
  return false
}

/** The phone's own clock, signal and home line. They turn light or dark to suit what is behind them. Mockup only. */
export function Chrome() {
  const bar = useRef<HTMLDivElement>(null); const line = useRef<HTMLElement>(null)
  const now = nowOf(useBackend()); const [, tick] = useReducer((n: number) => n + 1, 0)
  useEffect(() => { const x = setInterval(tick, 15000); return () => clearInterval(x) }, [])
  useEffect(() => {
    const phone = bar.current!.parentElement!
    let raf = 0; const timers = new Set<number>()
    const look = () => {
      raf = 0
      if (!bar.current?.offsetParent && getComputedStyle(bar.current!).display === 'none') return // a real phone
      for (const el of [bar.current!.children[0], bar.current!.children[2], line.current!]) {
        const r = el.getBoundingClientRect()
        if (r.width) el.classList.toggle('light', darkAt(r.left + r.width / 2, r.top + r.height / 2, phone, 100))
      }
    }
    const soon = () => { if (!raf) raf = requestAnimationFrame(look) }
    const settle = () => { soon(); const t = window.setTimeout(() => { timers.delete(t); soon() }, 450); timers.add(t) } // again after the slide-in
    const seen = new MutationObserver(settle)
    seen.observe(phone, { childList: true, subtree: true })
    const shown = new ResizeObserver(settle); shown.observe(phone) // also fires when a hidden phone is switched on
    phone.addEventListener('scroll', soon, true); addEventListener('resize', soon); addEventListener('scroll', soon)
    settle()
    return () => { seen.disconnect(); shown.disconnect(); cancelAnimationFrame(raf); timers.forEach(clearTimeout); phone.removeEventListener('scroll', soon, true); removeEventListener('resize', soon); removeEventListener('scroll', soon) }
  }, [])
  return <><div ref={bar} className="status" aria-hidden="true"><b>{wallClock(now)}</b><i className="island" /><svg viewBox="0 0 66 14" width="62" height="13" fill="currentColor"><rect y="8" width="3" height="5" rx="1" /><rect x="5" y="5.500" width="3" height="7.500" rx="1" /><rect x="10" y="3" width="3" height="10" rx="1" /><rect x="15" y=".5" width="3" height="12.500" rx="1" /><path d="M31 3c3 0 5.500 1.200 7.300 3l-1.500 1.600A8.300 8.300 0 0 0 31 5.200a8.300 8.300 0 0 0-5.800 2.400L23.700 6A10.400 10.400 0 0 1 31 3zm0 4.300c1.700 0 3.200.7 4.300 1.800L31 13.400l-4.300-4.300A6 6 0 0 1 31 7.300z" /><rect x="43.500" y="1" width="19" height="11.500" rx="3.500" fill="none" stroke="currentColor" opacity=".5" /><rect x="45.200" y="2.700" width="13" height="8.100" rx="2" /><rect x="64" y="5" width="1.600" height="4" rx=".8" opacity=".5" /></svg></div><i ref={line} className="homeline" aria-hidden="true" /></>
}
