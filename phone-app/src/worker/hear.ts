// What the worker said while the agent waits for an answer: a number of hours, yes, no, or something else.
// Phones write the same Urdu words in Urdu, Hindi or English letters, and spell them many ways.
import type { Lang } from '../i18n'

export const MAX_HOURS = 12
export const ENGLISH = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'].map(w => [w])
export const URDU = [
  ['ek', 'aik', 'ایک', 'एक'], ['do', 'دو', 'दो'], ['teen', 'tin', 'تین', 'तीन'], ['char', 'chaar', 'چار', 'चार'], ['paanch', 'panch', 'پانچ', 'पांच', 'पाँच'], ['chhe', 'chay', 'cheh', 'che', 'چھ', 'چھے', 'छह', 'छः', 'छे', 'छ'],
  ['saat', 'sat', 'سات', 'सात'], ['aath', 'ath', 'آٹھ', 'आठ'], ['nau', 'نو', 'नौ'], ['das', 'dus', 'دس', 'दस'], ['gyarah', 'giyara', 'گیارہ', 'ग्यारह'], ['barah', 'bara', 'بارہ', 'बारह'],
]
const NO = ['no', 'nope', 'not', 'nahi', 'nahin', 'nahe', 'nai', 'نہیں', 'نہی', 'نا', 'नहीं', 'नही', 'ना']
const YES = ['yes', 'yeah', 'ok', 'okay', 'sure', 'haan', 'han', 'haa', 'ji', 'theek', 'thik', 'pakka', 'ہاں', 'جی', 'ٹھیک', 'اوکے', 'پکا', 'हां', 'हाँ', 'जी', 'ठीक', 'पक्का', 'ओके']
const HOUR = /^(gh?[aeu]n?t|hours?$|hrs?$|گھنٹ|گھن|घंट|घण्ट|घन्ट)/

/** Small letters, and the digits everybody can read. */
export const plain = (said: string) => said.toLowerCase().normalize('NFC').replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6F0)).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966))

export function answerIn(said: string, lang: Lang): number | 'yes' | 'no' | null {
  const words = plain(said)
    .replace(/(\d)(?=\p{L})/gu, '$1 ').split(/[^\p{L}\p{M}\d]+/u).filter(Boolean)
  const lists = lang === 'en' ? [ENGLISH] : [ENGLISH, URDU] // in English, "do" is not two
  const count = (w = '') => { const n = /^\d+$/.test(w) ? Number(w) : Math.max(...lists.map(l => l.findIndex(same => same.includes(w)))) + 1; return n >= 1 && n <= MAX_HOURS ? n : 0 }
  const at = words.findIndex((w, i) => i > 0 && HOUR.test(w) && count(words[i - 1])) // "kal 2 bajay se 3 ghantay" is three
  if (at > 0) return count(words[at - 1])
  const n = words.map(w => count(w)).find(Boolean)
  if (n) return n
  return words.some(w => NO.includes(w)) ? 'no' : words.some(w => YES.includes(w)) ? 'yes' : HOUR.test(words[0] ?? '') && words.length === 1 ? 1 : null
}
