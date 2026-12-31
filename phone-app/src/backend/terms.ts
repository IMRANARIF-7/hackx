// The worker's own conditions ("shartein"): when he is free, his lowest pay, how far he goes and what other work he does.
import { atHour, MIN } from '../when'
import { ENGLISH, plain, URDU } from '../worker/hear'
import type { Breaks, Job, OwnWork, Slot, Terms, Trade } from './types'

export const SLOTS: Slot[] = ['morning', 'noon', 'evening']
/** From and until, on a 24-hour clock. */
export const SLOT_HOURS: Record<Slot, [number, number]> = { morning: [7, 12], noon: [12, 17], evening: [17, 21] }
export const KMS = [3, 5, 10, 15]
export const OWN_WORK: OwnWork[] = ['clean', 'carwash', 'garden', 'labour']
export const MIN_RATE = 100, MAX_RATE = 1000, OWN_MAX = 6
export const firstTerms = (isNew: boolean): Terms => ({ slots: SLOTS, minRate: 200, maxKm: 10, also: isNew ? [] : ['labour'], own: [] })

/** The first condition a job does not meet. `rate` is the most this customer pays for one hour. */
export function broken(terms: Terms | null, trade: Trade, j: Pick<Job, 'trade' | 'at' | 'guess'>, rate: number, km: number): Breaks | undefined {
  if (!terms) return
  if (j.trade !== trade && !(terms.also as string[]).includes(j.trade)) return 'kind'
  for (let at = j.at; at < j.at + j.guess * 60 * MIN; at += 30 * MIN) if (!terms.slots.some(x => at >= atHour(at, SLOT_HOURS[x][0]) && at < atHour(at, SLOT_HOURS[x][1]))) return 'when'
  if (km > terms.maxKm) return 'far'
  if (rate < terms.minRate) return 'pay'
}

// --- understanding the worker's words, when no AI does it ---
// The same words in Urdu, Hindi or English letters: phones write them differently.
const SLOT_WORDS: [Slot, RegExp][] = [['morning', /subh?ah?|morning|صبح|सुबह/], ['noon', /dop[ae]?h[ae]?r|dupeh?a?r|noon|دوپہر|दोपहर/], ['evening', /shaa?m|evening|شام|शाम/]]
const OWN_WORDS: [OwnWork, RegExp][] = [
  ['carwash', /(g[ah]*r+i|\bcars?\b|گاڑی|गाड़ी|गाड़ी).*(dho|wash|clean|safaa?i|saaf|دھو|صاف|صفائی|धो|साफ|सफ)|(wash|clean).*\bcars?\b/],
  ['clean', /safaa?i|jhaa?r?u|clean|صفائی|جھاڑو|सफाई|सफ़ाई|झाड़ू/],
  ['garden', /baa?gh?w?baa?n|\bmaa?li\b|garden|باغبان|مالی|बागवान|बाग़बान|बागबानी|माली/],
  ['labour', /mazdoo?r|labou?r|loading|مزدور|मज़दूर|मजदूर|मज़दूर/],
]
const ANY_TIME = /har waqt|poora din|sara din|any ?time|all day|whole day|ہر وقت|پورا دن|سارا دن|हर वक्त|पूरा दिन|सारा दिन/
const NOT = /\bnah?[iy]n?\b|\bna\b|\bmat\b|\bno\b|\bnot\b|n't\b|without|hata|remove|نہیں|ہٹا|मत(?=\s|$)|नहीं|हटा/
const SPLIT = /[,،۔]|\.\s|\baur\b|\band\b|\blekin\b|\bbut\b|\sاور\s|\sلیکن\s|\sऔर\s|\sलेकिन\s/
const KM = /(\d+(?:\.\d+)?)\s*(?:km|k\.m|kilo|کلو|کیلو|کے ایم|किलो|कि)/
const FILLER = new Set('main mein mai mujhe aur bhi ek i can also do kar karta karti karna sakta sakti leta leti hoon hun hu hai aata ata aati jaanta janta میں مجھے بھی کر کرتا کرتی سکتا سکتی لیتا ہوں ہے آتا آتی جانتا मैं मुझे भी कर करता करती सकता सकती लेता हूं हूँ है आता आती जानता'.split(' '))

/** "teen sau" -> 300, "paanch km" -> 5 km */
function numbersIn(said: string): string {
  let w = plain(said).replace(/(\d),(?=\d{3})/g, '$1').replace(/(dhaa?i|ڈھائی|ढाई) (sau|سو|सौ)/g, '250').replace(/(derh|dedh|ڈیڑھ|डेढ़) (sau|سو|सौ)/g, '150')
  URDU.forEach((same, i) => {
    const word = `(^|[\\s,،])(?:${[...same, ...ENGLISH[i], String(i + 1)].join('|')})`
    w = w.replace(new RegExp(`${word}\\s+(?:sau|so|سو|सौ|hundred)(?=[\\s,،]|$)(\\s+(?:pachaa?s|پچاس|पचास|fifty|50)(?=[\\s,،]|$))?`, 'g'), (_, before, half) => before + ((i + 1) * 100 + (half ? 50 : 0)))
      .replace(new RegExp(`${word}(?=\\s+(?:km|kilo|کلو|کیلو|किलो))`, 'g'), (_, before) => before + (i + 1))
  })
  return w.replace(/(^|\s)(pandrah|پندرہ|पंद्रह|fifteen)(?=\s)/g, '$115')
}
/** "main tiles bhi lagata hoon" -> "Tiles bhi lagata" */
function ownWords(part: string): string {
  const w = part.trim().split(/\s+/); const filler = (x = '') => FILLER.has(x.toLowerCase())
  while (w.length && filler(w[0])) w.shift()
  while (w.length && filler(w[w.length - 1])) w.pop()
  const text = w.join(' ').slice(0, 40)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Finds conditions in what the worker said, on top of the ones he has. `only: 'work'` listens for other work and nothing else. */
export function termsIn(said: string, now: Terms, only?: 'work'): Terms | null {
  const w = numbersIn(said); const next = { ...now }; let found = false
  const good: Slot[] = [], bad: Slot[] = [], own: string[] = []; const spoken = said.split(SPLIT); let also = [...now.also]
  w.split(SPLIT).forEach((part, i) => {
    const off = NOT.test(part); const work = OWN_WORDS.find(([, r]) => r.test(part))?.[0]
    if (work) { found = true; also = off ? also.filter(x => x !== work) : [...new Set([...also, work])] }
    else if (only && !off) { const mine = ownWords(spoken[i] ?? part); if (mine.length > 1) own.push(mine) }
    if (!only) for (const [x, r] of SLOT_WORDS) if (r.test(part)) (off ? bad : good).push(x)
  })
  next.also = also
  if (own.length) { found = true; next.own = [...now.own, ...own.filter(x => !now.own.some(y => y.toLowerCase() === x.toLowerCase()))].slice(-OWN_MAX) }
  if (only) return found ? next : null
  if (ANY_TIME.test(w)) { next.slots = SLOTS; found = true }
  else if (good.length || bad.length) { const from = good.length ? good : now.slots; const list = SLOTS.filter(x => from.includes(x) && !bad.includes(x)); if (list.length) { next.slots = list; found = true } }
  const km = w.match(KM)
  if (km) { next.maxKm = KMS.filter(x => x <= +km[1]).pop() ?? KMS[0]; found = true }
  const rate = (w.replace(new RegExp(KM, 'g'), ' ').match(/\d+/g) ?? []).map(Number).find(x => x >= 50 && x <= 5000)
  if (rate) { next.minRate = Math.max(MIN_RATE, Math.min(MAX_RATE, Math.round(rate / 10) * 10)); found = true }
  return found ? next : null
}
