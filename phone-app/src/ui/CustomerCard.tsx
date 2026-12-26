import { Check, Star } from './icons'
import { workerById } from '../backend/mock'
import type { Key } from '../i18n'
import { useBackend, useT } from '../phone'
import { Face, Mark } from './art'
import { Reviews, wname } from './kit'

/** The customer's side of the Hunar Card. Only workers see the stars and what other workers say, never the customer (`own`). */
export function CustomerCard({ name, own }: { name: string; own?: boolean }) {
  const t = useT(); const s = useBackend(); const c = s.customers[name]
  const full = s.jobs.find(j => j.customer[0] === name)?.customer ?? s.talks.find(x => x.customer[0] === name)?.customer ?? [name, name, name] as [string, string, string]
  const fresh = s.jobs.filter(j => j.customer[0] === name && j.customerStars > 0 && j.id !== 'p1')
  const said: [string, number, Key][] = !c?.rating ? [] : c.paysOnTime ? [['yousaf', 5, 'cr1'], ['bilal', 5, 'cr2']] : [['rashid', 4, 'cr2'], ['naveed', 3, 'cr3']]
  return (
    <div className="hunar-wrap">
      <article className="hunar cust">
        <div className="hunar-top"><b>{t('customer_card')}</b><Mark size={28} /></div>
        <div className="hunar-who"><Face look={c?.look ?? 7} size={68} /><div><h2>{t.pick(full)}</h2><p>{t('customer')}</p></div></div>
        {c?.paysOnTime && <div className="seal"><Check />{t('pays_on_time')}</div>}
        <dl>{!own && <div><dt>{t('stars')}</dt><dd>{c?.rating ? <>{c.rating.toFixed(1)}<Star /></> : t('new_short')}</dd></div>}<div><dt>{t('jobs_given_l')}</dt><dd>{c?.jobs ?? 0}</dd></div>{!own && <div><dt>{t('ratings_l')}</dt><dd>{c?.ratings ?? 0}</dd></div>}</dl>
      </article>
      {!own && <Reviews title={t('workers_say')} items={[...fresh.map(j => ({ id: j.id, name: wname(t, j.workerId), look: workerById(j.workerId).look, stars: j.customerStars })), ...said.map(([w, n, k]) => ({ id: k, name: wname(t, w), look: workerById(w).look, stars: n, text: t(k) }))]} />}
    </div>
  )
}
