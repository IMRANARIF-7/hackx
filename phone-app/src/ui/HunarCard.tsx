import { Clock, SealCheck, Star } from './icons'
import { workerById } from '../backend/mock'
import type { Key } from '../i18n'
import { useBackend, useT } from '../phone'
import { Face, Mark, TradePic } from './art'
import { Reviews, tradeKey, whoKey, type Said } from './kit'

export function HunarCard({ id, full }: { id: string; full?: boolean }) {
  const t = useT(); const s = useBackend()
  const w = workerById(id)
  const me = id === 'akram'
  const verified = me ? s.me.verified : w.verified
  const done = me ? s.me.jobsDone : w.jobsDone
  const isNew = me && s.me.isNew
  const trades = isNew ? [s.me.trade] : w.trades
  const mine = s.jobs.filter(j => j.workerId === id && j.stars > 0 && j.id !== 'j0')
  const level = isNew ? 0 : 2
  const praise: Said[] = isNew ? [] : [
    { id: 'r1', name: t.pick(['Rubina', 'Rubina', 'روبینہ']), look: 6, stars: 5, text: t('r1') },
    { id: 'r2', name: t.pick(['Mr Hamid', 'Hamid Sahab', 'حامد صاحب']), look: 5, stars: 5, text: t('r2') },
    { id: 'r3', name: t.pick(['Kashif Store', 'Kashif Store', 'کاشف اسٹور']), look: 7, stars: 4, text: t('r3') },
  ]
  return (
    <div className="hunar-wrap">
      <article className="hunar">
        <div className="hunar-top"><b>{t('hunar_card')}</b><Mark size={28} /></div>
        <div className="hunar-who"><Face look={w.look} size={68} /><div><h2>{isNew ? t(whoKey(trades[0])) : t.pick(w.name)}</h2>{!isNew && <p>{t(whoKey(trades[0]))}</p>}</div></div>
        <div className={`seal ${verified ? '' : 'wait'}`}>{verified ? <SealCheck weight="fill" /> : <Clock weight="fill" />}{t(verified ? 'ngo_ok' : 'ngo_wait')}</div>
        <dl><div><dt>{t('jobs_done')}</dt><dd>{done}</dd></div>{!isNew && <div><dt>{t('stars')}</dt><dd>{w.rating}<Star weight="fill" /></dd></div>}<div><dt>{t('ladder')}</dt><dd className="word">{t((['l1', 'l2', 'l3', 'l4'] as Key[])[level])}</dd></div></dl>
      </article>
      <section><h2>{t('skills')}</h2><div className="skills">{trades.map(x => <span key={x}><TradePic trade={x} size={28} />{t(tradeKey(x))}</span>)}</div></section>
      {full && <section><h2>{t('ladder')}</h2><ol className="climb">{(['l1', 'l2', 'l3', 'l4'] as Key[]).map((k, i) => <li key={k} className={i < level ? 'past' : i === level ? 'now' : ''}><i /><span>{t(k)}</span></li>)}</ol></section>}
      <Reviews title={t('reviews')} items={[...mine.map(j => ({ id: j.id, name: t.pick(j.customer), look: s.customers[j.customer[0]]?.look ?? 7, stars: j.stars })), ...praise]} />
    </div>
  )
}
