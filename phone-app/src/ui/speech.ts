import { useEffect, useRef, useState } from 'react'
import { twinOf, type Lang } from '../i18n'

const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined
let current: symbol | null = null
let run = 0
let queue: SpeechSynthesisUtterance[] = [] // kept here, or some browsers forget them half way
const subs = new Set<() => void>()
const tell = () => subs.forEach(f => f())
synth?.getVoices() // some browsers load the list only after the first ask

export interface Line { text: string; el?: HTMLElement }

/** An Urdu voice reads Urdu. Most laptops have none, so a Hindi or English voice reads the same words in Roman Urdu. */
function chooseVoice(lang: Lang): { voice?: SpeechSynthesisVoice; code: string; as: Lang } {
  const all = synth!.getVoices(); const find = (x: string) => all.find(v => v.lang.toLowerCase().replace('_', '-').startsWith(x))
  if (lang === 'en') { const voice = find('en-in') ?? find('en'); return { voice, code: voice?.lang ?? 'en-US', as: 'en' } }
  const ur = find('ur')
  if (ur || !all.length) return { voice: ur, code: 'ur-PK', as: 'ur' }
  const other = find('hi') ?? find('en-in') ?? find('en')
  return { voice: other, code: other?.lang ?? 'en-US', as: 'roman' }
}
const TIMES = { en: ' times ', roman: ' zarb ', ur: ' ضرب ' }
const words = (text: string, as: Lang) => twinOf(text, as)
  .replace(/(\d),(?=\d{3})/g, '$1').replace(/Rs (\d+)/g, as === 'en' ? '$1 rupees' : '$1 rupay').replace(/×/g, TIMES[as]).replace(/ · /g, ', ')

/** Reads the lines one after another. Returns false when this browser cannot speak at all. */
export function speak(lines: Line[], lang: Lang, key: symbol): boolean {
  if (!synth || !lines.length) return false
  hush()
  const me = ++run; const v = chooseVoice(lang)
  const done = () => { if (me === run) hush() }
  queue = lines.map(({ text, el }, i) => {
    const u = new SpeechSynthesisUtterance(words(text, v.as))
    u.lang = v.code; if (v.voice) u.voice = v.voice
    u.rate = 0.9
    u.onstart = () => { if (me === run) mark(el) }
    u.onend = () => { if (i === lines.length - 1) done() }
    u.onerror = u.onend // one unreadable word must not end the page
    return u
  })
  current = key
  queue.forEach(u => synth.speak(u))
  tell()
  return true
}
/** Stops the voice. With a key, only if that reader is the one speaking. */
export function hush(key?: symbol) { if (key && current !== key) return; run++; queue = []; synth?.cancel(); mark(); current = null; tell() }

/** Shows which words are being read, and brings them into view. */
let marked: HTMLElement | undefined
function mark(el?: HTMLElement) {
  marked?.removeAttribute('data-reading'); marked = el
  if (!el?.isConnected) return
  el.setAttribute('data-reading', '')
  const box = el.closest<HTMLElement>('.scroll')
  if (!box) return
  const b = box.getBoundingClientRect(); const r = el.getBoundingClientRect(); const zoom = b.height / box.offsetHeight || 1 // the mockup may be scaled
  const low = b.bottom - (box.parentElement?.querySelector(':scope > .tabs') ? 110 : 16) * zoom; const high = b.top + 50 * zoom
  if (r.bottom > low || r.top < high) box.scrollBy({ top: (r.top - b.top) / zoom - 90, behavior: 'smooth' })
}

const SKIP = '[aria-hidden=true], .dayrow .left, .listen, .say, .round, .tabs, .cal, .wheels, .testlink, svg, input[type=file], [hidden]'
const GROUP = 'li, p, h1, h2, h3, button, a, output, label, dl > div, .payline > div, .picked, .whenbit, .ring-in, .seal, .tag'
/** Everything written on the screen, in order. */
export function pageLines(screen: HTMLElement, chosen: string): Line[] {
  const out: Line[] = []
  const add = (text: string, el: HTMLElement) => { const x = text.replace(/\s+/g, ' ').trim(); if (/[\p{L}\p{N}]/u.test(x) && out[out.length - 1]?.text !== x) out.push({ text: x, el }) }
  const bits = (el: Element): string[] => {
    if (el.matches(SKIP)) return []
    if (el.matches('[role=img], .ringbtn')) return [el.getAttribute('aria-label') ?? '']
    const parts: string[] = []; let own = ''
    el.childNodes.forEach(n => { if (n instanceof Text) own += n.data; else if (n instanceof Element) { if (own.trim()) parts.push(own); own = ''; parts.push(...bits(n)) } })
    if (own.trim()) parts.push(own)
    if (parts.length && el.getAttribute('aria-pressed') === 'true') parts.push(chosen)
    return parts
  }
  const walk = (el: HTMLElement) => {
    if (el.matches(SKIP)) return
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return add(el.value || el.placeholder, el)
    if (el.matches('dl > div')) { const [name, value] = bits(el); return add(/^[\d.]+$/.test(value) ? `${value} ${name}` : `${name}, ${value}`, el) } // "46 jobs done"
    if (el.matches('[role=img], .ringbtn') || (el.matches(GROUP) && !el.querySelector(`${GROUP}, input, textarea`))) return add(bits(el).join(', '), el)
    el.childNodes.forEach(n => { if (n instanceof Text) add(n.data, el); else if (n instanceof HTMLElement) walk(n) })
  }
  walk(screen.querySelector<HTMLElement>('.sheet') ?? screen)
  return out
}

export function useSpeaking(key: symbol) {
  const [, f] = useState(0)
  useEffect(() => { const g = () => f(x => x + 1); subs.add(g); return () => { subs.delete(g) } }, [])
  return current === key
}

type Rec = { lang: string; onresult: (e: { results: { 0: { transcript: string } }[] }) => void; onerror: () => void; onend: () => void; start(): void; stop(): void }
const W = (typeof window !== 'undefined' ? window : {}) as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }
const SR = W.SpeechRecognition ?? W.webkitSpeechRecognition

/** Listens once and hands back the words. `start` returns false when this browser cannot listen. */
export function useMic(lang: Lang, onText: (words: string) => void) {
  const [on, setOn] = useState(false); const [failed, setFailed] = useState(0)
  const rec = useRef<Rec | null>(null); const cb = useRef(onText); cb.current = onText
  useEffect(() => () => { const r = rec.current; if (r) { r.onresult = () => {}; r.stop() } }, [])
  const start = () => {
    if (!SR) return false
    try {
      const r = new SR(); rec.current = r; r.lang = lang === 'en' ? 'en-US' : 'ur-PK'
      r.onresult = e => cb.current(e.results[0][0].transcript)
      r.onerror = () => { setOn(false); setFailed(n => n + 1) } // not allowed, or nothing heard
      r.onend = () => setOn(false)
      r.start(); setOn(true); return true
    } catch { return false }
  }
  return { on, failed, can: !!SR, start, stop: () => rec.current?.stop() }
}
