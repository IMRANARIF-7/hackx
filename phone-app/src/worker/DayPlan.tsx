// The worker's calendar: dots on the days with work, and the whole day laid out by the clock when a day is tapped.
import { useEffect, useState } from 'react'
import type { Job } from '../backend/types'
import type { T } from '../i18n'
import { useBackend, usePhone, useT } from '../phone'
import { AgentFace, TradePic } from '../ui/art'
import { areaName } from '../ui/AreaMap'
import { CaretRight, MapPin, Moon } from '../ui/icons'
import { earned, myJobs, Say, Screen, tradeKey } from '../ui/kit'
import { hush, speak } from '../ui/speech'
import { Month } from '../ui/WhenPicker'
import { addDays, clock, dayName, dayStart, hourOnly, MIN, nowOf, ringDay, sameDay } from '../when'

const endOf = (j: Job) => j.at + (j.hours || j.guess) * 60 * MIN
const count = (t: T, n: number) => t(n === 1 ? 'job_1' : 'jobs_n', { n })

export function DayPlan() {
  const s = useBackend(); const t = useT(); const p = usePhone(); const now = nowOf(s)
  const [day, setDay] = useState(() => ringDay(s, 'akram')); const [key] = useState(() => Symbol())
  useEffect(() => () => hush(key), [key])
  const off = (d: number) => !myJobs(s, d).length && ((!s.me.available && sameDay(d, addDays(now, 1))))
  const free = (d: number) => t(off(d) ? 'day_off' : 'day_free')
  const lines = (d: number) => { const list = myJobs(s, d); return [dayName(t, d, now), ...(list.length ? [count(t, list.length), ...list.flatMap(j => [t('from_to', { a: clock(t, j.at), b: clock(t, endOf(j)) }), t(tradeKey(j.trade)), t.pick(j.customer), areaName(t, j.place)])] : [free(d)])] }
  const pick = (d: number) => { setDay(d); speak(lines(d).map(text => ({ text })), t.lang, key) } // tapping a day also tells it
  const jobs = myJobs(s, day)
  const left = sameDay(day, ringDay(s, 'akram')) && s.me.available ? s.me.target - earned(s, day) : 0 // what the agent is still looking for
  return (
    <Screen title={t('calendar')} reader={false} className="dayplan">
      <Month value={day} now={now} onPick={pick} jobsOn={d => myJobs(s, d).length} />
      <section aria-live="polite">
        <div className="dp-head"><span><h2>{dayName(t, day, now)}</h2>{jobs.length > 0 && <p>{count(t, jobs.length)} · {t.rs(earned(s, day))}</p>}</span><Say key={day} lines={lines(day)} /></div>
        {jobs.length ? <ol className="dp-list">{jobs.map(j => (
          <li key={j.id} className={j.phase}>
            <span className="dp-time"><b>{clock(t, j.at)}</b><small>{t('until', { b: hourOnly(t, endOf(j)) })}</small></span>
            <button type="button" onClick={() => p.go('job', j.id)}><TradePic trade={j.trade} size={44} /><span><b>{t(tradeKey(j.trade))}</b><small>{t.pick(j.customer)}</small><small><MapPin weight="fill" />{areaName(t, j.place)}</small></span><CaretRight className="flip" /></button>
          </li>
        ))}{left > 0 && <li className="dp-hole"><AgentFace side="worker" size={48} /><span><b>{t('more_needed', { rs: t.rs(left) })}</b><small>{t('empty_slot')}</small></span></li>}</ol> : <div className="dp-free">{off(day) ? <i><Moon weight="fill" /></i> : <AgentFace side="worker" size={48} />}<span><b>{free(day)}</b>{!off(day) && day >= dayStart(now) && <small>{t('empty_slot')}</small>}</span></div>}
      </section>
    </Screen>
  )
}
