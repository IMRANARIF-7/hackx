// Dates and times: small sums, and how they are said in each language.
import type { Job, State } from './backend/types'
import { twinned, type T } from './i18n'

export const MIN = 60e3
/** The app's clock. `skip` is only used by the demo, to jump ahead to the work day. */
export const nowOf = (s: { skip: number }) => Date.now() + s.skip
export const dayStart = (at: number) => new Date(at).setHours(0, 0, 0, 0)
export const addDays = (at: number, n: number) => { const d = new Date(at); return d.setDate(d.getDate() + n) }
export const atHour = (day: number, h: number, m = 0) => new Date(day).setHours(h, m, 0, 0)
export const sameDay = (a: number, b: number) => dayStart(a) === dayStart(b)

/** The day on the worker's ring: today if there is work today, otherwise tomorrow. */
export function ringDay(s: Pick<State, 'jobs' | 'skip'>, worker: string) {
  const today = dayStart(nowOf(s))
  return s.jobs.some(j => j.workerId === worker && BUSY.includes(j.phase) && sameDay(j.at, today)) ? today : addDays(today, 1)
}
export const BUSY: Job['phase'][] = ['booked', 'working', 'finished', 'paid']

export type Part = 'morning' | 'noon' | 'evening' | 'night'
export function partOf(at: number): Part { const h = new Date(at).getHours(); return h < 4 || h >= 20 ? 'night' : h < 12 ? 'morning' : h < 16 ? 'noon' : 'evening' }
/** Which of the three pictures suits this time: sunrise, sun or moon. */
export const slotOf = (at: number): 'morning' | 'noon' | 'evening' => { const h = new Date(at).getHours(); return h < 4 || h >= 17 ? 'evening' : h < 12 ? 'morning' : 'noon' }

type Names = [en: string[], roman: string[], ur: string[]]
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONTHS: Names = [EN_MONTHS, EN_MONTHS, ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر']]
const DAYS: Names = [ // from Monday
  ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], ['Peer', 'Mangal', 'Budh', 'Jumerat', 'Juma', 'Hafta', 'Itwar'], ['پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ', 'اتوار'],
]
const col = (t: T) => (t.lang === 'en' ? 0 : t.lang === 'roman' ? 1 : 2)
export const weekdays = (t: T) => DAYS[col(t)]
export const monthName = twinned((t, at: number) => MONTHS[col(t)][new Date(at).getMonth()])

/** "Friday 2 January", always the full date. */
export const dateName = twinned((t, at: number) => {
  const d = new Date(at); const m = monthName(t, at)
  return `${weekdays(t)[(d.getDay() + 6) % 7]} ${d.getDate()} ${t.lang === 'ur' ? m : m.slice(0, 3)}${at - Date.now() > 300 * 24 * 60 * MIN ? ' ' + d.getFullYear() : ''}`
})
/** "Today", "Tomorrow" or the date. */
export const dayName = twinned((t, at: number, now: number) => {
  return sameDay(at, now) ? t('today') : sameDay(at, addDays(now, 1)) ? t('tomorrow') : dateName(t, at)
})
/** The same, inside a sentence. */
export const dayIn = twinned((t, at: number, now: number) => {
  const s = dayName(t, at, now); const near = at < addDays(dayStart(now), 2)
  return near ? s.toLowerCase() : t.lang === 'en' ? `on ${s}` : t.lang === 'ur' ? `${s} کو` : `${s} ko`
})

const digits = (at: number) => { const d = new Date(at); const m = d.getMinutes(); return `${d.getHours() % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}` }
export const wallClock = (at: number) => { const d = new Date(at); return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}` }
/** "2:30 PM", "Dopahar 2:30 bajay" */
export const clock: (t: T, at: number) => string = twinned((t, at: number) => {
  return t.lang === 'en' ? `${digits(at)} ${new Date(at).getHours() < 12 ? 'AM' : 'PM'}` : `${t(partOf(at))} ${hourOnly(t, at)}`
})
export const hourOnly: (t: T, at: number) => string = twinned((t, at: number) => {
  return t.lang === 'en' ? clock(t, at) : `${digits(at)} ${t.lang === 'ur' ? 'بجے' : 'bajay'}`
})
/** Day and time together: "Tomorrow, 2:30 PM" */
export const whenName = twinned((t, at: number, now: number) => `${dayName(t, at, now)}${t.lang === 'ur' ? '،' : ','} ${clock(t, at)}`)
