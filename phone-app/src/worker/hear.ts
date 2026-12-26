// What the worker said while the agent waits for an answer: a number of hours, yes, no, or something else.
import type { Lang } from '../i18n'

export const MAX_HOURS = 12
const ENGLISH = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const ROMAN = ['ek', 'do', 'teen', 'char', 'paanch', 'chhe', 'saat', 'aath', 'nau', 'das', 'gyarah', 'barah']
const URDU = ['ایک', 'دو', 'تین', 'چار', 'پانچ', 'چھ', 'سات', 'آٹھ', 'نو', 'دس', 'گیارہ', 'بارہ']
const NO = ['no', 'nope', 'not', 'nahi', 'nahin', 'nai', 'نہیں', 'نہی', 'نا']
const YES = ['yes', 'yeah', 'ok', 'okay', 'sure', 'haan', 'han', 'ji', 'theek', 'pakka', 'ہاں', 'جی', 'ٹھیک', 'اوکے', 'پکا']

export function answerIn(said: string, lang: Lang): number | 'yes' | 'no' | null {
  const words = said.toLowerCase().replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6F0)).split(/[^\p{L}\p{M}\d]+/u)
  const lists = lang === 'en' ? [ENGLISH] : [ENGLISH, ROMAN, URDU] // in English, "do" is not two
  for (const w of words) {
    const n = /^\d+$/.test(w) ? Number(w) : Math.max(...lists.map(l => l.indexOf(w))) + 1
    if (n >= 1 && n <= MAX_HOURS) return n
  }
  return words.some(w => NO.includes(w)) ? 'no' : words.some(w => YES.includes(w)) ? 'yes' : null
}
