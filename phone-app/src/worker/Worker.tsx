// The worker's phone. One thing at a time: every screen shows one picture, a few words and one big answer.
import { useEffect } from 'react'
import { useBackend, usePhone, usePhoneState, useT } from '../phone'
import { TalkScreen } from '../ui/Agent'
import { CustomerCard } from '../ui/CustomerCard'
import { HunarCard } from '../ui/HunarCard'
import { News, Screen } from '../ui/kit'
import { DayPlan } from './DayPlan'
import { Home } from './Home'
import { JobDay } from './JobDay'
import { More } from './More'
import { Offer } from './Offer'
import { Talks } from './Talks'
import { Terms } from './Terms'
import { Voice } from './Voice'

export function WorkerApp() {
  const { stack } = usePhoneState(); const t = useT()
  const r = stack[stack.length - 1]
  switch (r.name) {
    case 'talks': return <Talks />
    case 'talk': return <TalkScreen key={r.id} id={r.id!} />
    case 'offer': return <Offer key={r.id} id={r.id!} />
    case 'job': return <JobDay key={r.id} id={r.id!} />
    case 'more': return <More />
    case 'terms': return <Terms />
    case 'calendar': return <DayPlan />
    case 'news': return <AllNews />
    case 'card': return <Screen title={t('hunar_card')}><HunarCard id="akram" full /></Screen>
    case 'customer': return <Screen title={t('customer_card')}><CustomerCard name={r.id!} /></Screen>
    case 'agent': return <><Home /><Voice listen={r.id === 'mic'} /></>
    default: return <Home />
  }
}
function AllNews() {
  const s = useBackend(); const t = useT(); const p = usePhone(); const newest = s.workerFeed[0]?.id
  useEffect(() => { if (newest) p.set({ seen: newest }) }, [newest])
  return <Screen title={t('news')}><News items={s.workerFeed} even /></Screen>
}
