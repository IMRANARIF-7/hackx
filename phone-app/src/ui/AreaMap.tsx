// Lahore, simplified. The areas sit roughly where they are in real life, so a person can point at theirs without typing.
import type { Area } from '../backend/types'
import type { Key, T } from '../i18n'
import { useT } from '../phone'
import type { Place } from '../backend/types'

export const AREAS: Record<Area, { lat: number; lng: number; en: string; x: number; y: number }> = {
  shehar: { lat: 31.583, lng: 74.315, en: 'Walled City', x: 40, y: 12 },
  shalimar: { lat: 31.588, lng: 74.382, en: 'Shalimar', x: 80, y: 14 },
  iqbal: { lat: 31.513, lng: 74.285, en: 'Allama Iqbal Town', x: 21, y: 42 },
  gulberg: { lat: 31.52, lng: 74.35, en: 'Gulberg', x: 55, y: 38 },
  cantt: { lat: 31.525, lng: 74.385, en: 'Lahore Cantt', x: 84, y: 41 },
  model: { lat: 31.485, lng: 74.325, en: 'Model Town', x: 49, y: 63 },
  johar: { lat: 31.468, lng: 74.275, en: 'Johar Town', x: 18, y: 70 },
  dha: { lat: 31.472, lng: 74.405, en: 'DHA', x: 82, y: 69 },
  wapda: { lat: 31.43, lng: 74.265, en: 'Wapda Town', x: 36, y: 89 },
}
const LIST = Object.keys(AREAS) as Area[]

export const areaName = (t: T, p: Place) => t(p.area ? `ar_${p.area}` as Key : 'pin_place')
/** The nearest area, or null when the person is not in Lahore. */
export function nearest(lat: number, lng: number): Area | null {
  const km = (a: Area) => Math.hypot(lat - AREAS[a].lat, (lng - AREAS[a].lng) * 0.853) * 111
  const best = LIST.reduce((a, b) => (km(b) < km(a) ? b : a))
  return km(best) < 12 ? best : null
}
export const mapUrl = (p: Place) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.lat !== undefined ? `${p.lat},${p.lng}` : `${p.detail ? p.detail + ', ' : ''}${p.area ? AREAS[p.area].en : ''}, Lahore`)}`

export function AreaMap({ value, onPick }: { value: Area | null; onPick: (a: Area) => void }) {
  const t = useT()
  return (
    <div className="areamap" role="group" aria-label={t('choose_area')}>
      <svg viewBox="0 0 338 260" preserveAspectRatio="none" aria-hidden="true">
        <rect width="338" height="260" fill="#F6EDDD" />
        <path d="M0 0h96C70 30 38 40 0 92z" fill="#BFE0EA" /><path d="M96 0C70 30 38 40 0 92" fill="none" stroke="#93C9D8" strokeWidth="2" />
        <g fill="#D5E6C3"><ellipse cx="172" cy="128" rx="24" ry="13" /><ellipse cx="250" cy="66" rx="26" ry="12" /><ellipse cx="96" cy="196" rx="24" ry="12" /><ellipse cx="226" cy="222" rx="34" ry="14" /></g>
        <g fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round"><path d="M136 40C150 90 158 150 176 260" /><path d="M20 110C100 100 200 108 338 92" /><path d="M0 214C110 190 210 200 338 208" /><path d="M250 0C262 80 252 170 266 260" /></g>
        <path d="M338 26C240 60 190 84 130 130 90 160 60 190 30 260" fill="none" stroke="#8CCBE6" strokeWidth="6" />
      </svg>
      {LIST.map(a => (
        <button type="button" key={a} style={{ left: `${AREAS[a].x}%`, top: `${AREAS[a].y}%` }} aria-pressed={value === a} onClick={() => onPick(a)}>
          {value === a && <svg className="pin" viewBox="0 0 24 30" aria-hidden="true"><path d="M12 29C5 20 2 16 2 11a10 10 0 0 1 20 0c0 5-3 9-10 18z" fill="#A6361B" stroke="#fff" strokeWidth="1.5" /><circle cx="12" cy="11" r="4" fill="#FFC42E" /></svg>}
          <span>{t(`ar_${a}` as Key)}</span>
        </button>
      ))}
    </div>
  )
}
