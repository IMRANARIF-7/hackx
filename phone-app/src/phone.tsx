// What one phone remembers: language, which screen is open, the half-made job request.
import { createContext, useContext, useMemo, useSyncExternalStore } from 'react'
import { backend } from './backend/mock'
import type { Addon, AgentReply, FeedItem, Place, SafetyNote, State, StopReason, Trade } from './backend/types'
import { addDays, atHour, nowOf } from './when'
import { makeT, type Lang } from './i18n'

export type Role = 'worker' | 'customer'
export interface Route { name: string; id?: string }
export interface Draft { trade: Trade; guess: number; addons: Addon[]; safety: SafetyNote[]; budget: number | null; at: number; place: Place; note: string; photo?: string; sample?: Trade; stopped: StopReason[] }
export const emptyDraft = (): Draft => ({ trade: 'paint', guess: 2, addons: [], safety: [], budget: null, at: atHour(addDays(nowOf(backend.get()), 1), 14), place: backend.get().home, note: '', stopped: [] })

interface PhoneState { lang: Lang; signedIn: boolean; stack: Route[]; draft: Draft; locked: boolean; lockedAt: string | null; toast: string | null; chat: { me?: string; r?: AgentReply }[]; seen: string | null }

export class Phone {
  private s: PhoneState
  private subs = new Set<() => void>()
  constructor(readonly role: Role, private key: string | null) {
    let saved: Partial<PhoneState> = {}
    if (key) try { saved = JSON.parse(localStorage.getItem(key) ?? '{}') } catch { /* private mode */ }
    this.s = { lang: saved.lang ?? 'roman', signedIn: saved.signedIn ?? false, stack: [{ name: 'home' }], draft: emptyDraft(), locked: false, lockedAt: null, toast: null, chat: [], seen: null }
  }
  get = () => this.s
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  set(p: Partial<PhoneState>) {
    this.s = { ...this.s, ...p }
    if (this.key) try { localStorage.setItem(this.key, JSON.stringify({ lang: this.s.lang, signedIn: this.s.signedIn })) } catch { /* ignore */ }
    this.subs.forEach(f => f())
  }
  draft(p: Partial<Draft>) { this.set({ draft: { ...this.s.draft, ...p } }) }
  go(name: string, id?: string) { this.set({ stack: [...this.s.stack, { name, id }] }) }
  replace(name: string, id?: string) { this.set({ stack: [...this.s.stack.slice(0, -1), { name, id }] }) }
  back() { this.set({ stack: this.s.stack.length > 1 ? this.s.stack.slice(0, -1) : [{ name: 'home' }] }) }
  tab(name: string) { this.set({ stack: name === 'home' ? [{ name }] : [{ name: 'home' }, { name }] }) }
  toast(m: string) { this.set({ toast: m }); setTimeout(() => { if (this.s.toast === m) this.set({ toast: null }) }, 3500) }
  open(e: FeedItem) {
    if (this.role === 'worker') return e.kind === 'best_job' ? this.go('offer', e.jobId) : e.jobId && ['booked', 'paid'].includes(e.kind) ? this.go('job', e.jobId) : e.kind === 'review' ? this.tab('card') : undefined
    return e.jobId ? this.go('job', e.jobId) : undefined
  }
}

const Ctx = createContext<Phone>(null!)
export const PhoneProvider = Ctx.Provider
export const usePhone = () => useContext(Ctx)
export function usePhoneState() { const p = usePhone(); return useSyncExternalStore(p.subscribe, p.get) }
export function useT() { const { lang } = usePhoneState(); return useMemo(() => makeT(lang), [lang]) }
export function useBackend(): State { return useSyncExternalStore(backend.subscribe, backend.get) }

