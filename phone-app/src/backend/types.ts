// The contract between the screens and the backend.
// Screens only ever read `State` and call `Backend`. Replace mock.ts, keep these types.

export type Trade = 'paint' | 'tap' | 'electric' | 'labour' | 'brick' | 'wood'
export type Addon = 'ladder' | 'tools' | 'heavy' | 'rubbish'
export type Pay = 'cash' | 'jazzcash' | 'easypaisa'
export type WorkerId = string
export type Area = 'shehar' | 'shalimar' | 'iqbal' | 'gulberg' | 'cantt' | 'model' | 'johar' | 'dha' | 'wapda'
/** Where the work is. `area: null` means only the pin is known. The worker sees `detail` and the pin after the booking, not before. */
export interface Place { area: Area | null; detail: string; lat?: number; lng?: number }

export interface Worker {
  id: WorkerId
  name: [en: string, roman: string, ur: string]
  trades: Trade[]
  jobsDone: number
  rating: number
  verified: boolean // checked by the NGO
  km: number
  look: number // which drawn portrait to use
}

/** What the vision model returns for a photo. `trade: null` means "not sure, ask the customer". */
export interface PhotoReading {
  trade: Trade | null
  guess: number // hours. Only a starting point on the worker's phone: the worker decides
  addons: Addon[]
  safety: SafetyNote[]
}
export type SafetyNote = 'ladder' | 'power' | 'water' | 'dust' | 'heavy'

/** The fair price of ONE hour: rate x skill x add-ons. `lines` are the same sum, shown in rupees. */
export interface Quote {
  total: number // for one hour. Also the lowest the Referee allows
  lines: { kind: 'base' | 'skill' | Addon; amount: number }[]
}

/** How workers see a customer. `rating: null` means nobody has rated them yet. */
export interface CustomerInfo { rating: number | null; ratings: number; jobs: number; paysOnTime: boolean; look: number }

/** What a worker will and will not do. The worker's agent keeps to these on every job. */
export type Term = 'light' | 'pay' | 'near' | 'short' | 'day' | 'cash' | 'stars' | 'friday'
/** What the agent understood from the worker's words. `own` is a condition that fits none of the ready ones, kept in the worker's words. */
export interface HeardTerms { add: Term[]; remove: Term[]; own?: string }

export type Phase =
  | 'talking' // agents are agreeing a price
  | 'offer' // agents agree on the hourly price. The worker says yes and how many hours, then the customer says yes to the total
  | 'booked'
  | 'working'
  | 'finished' // work done, waiting for payment
  | 'paid'
  | 'none' // nobody free
  | 'cancelled'

/** What the two agents settle before the price. */
export type Topic = 'time' | 'place' | 'work' | 'terms' | 'trust' // terms: the worker's own conditions
/** Why the worker's agent chose this job, and why not the others it talked to. */
export type WhyYes = 'pay' | 'near' | 'free' | 'trust'
export type WhyNot = 'busy' | 'pay' | 'far' | 'stars' | 'terms'
export interface Choice { yes: WhyYes[]; terms?: Term[]; others: { id: string; customer: [string, string, string]; trade: Trade; rate: number; km: number; no: WhyNot }[] }

/** The customer's side of the same thing: one worker the customer's agent is weighing up, and what they ask for one hour (once they have said it).
 *  `best` is the top pick. `no` without a reason just means somebody else was better. */
export interface Scout { workerId: WorkerId; status: 'talking' | 'waiting' | 'best' | 'no'; rate?: number; no?: 'busy' | 'refused' | 'terms' }

export interface Bid { who: 'customer' | 'worker'; price: number } // for one hour

export interface Job {
  id: string
  trade: Trade
  at: number // when the worker should come, time in ms. Any day, any minute
  guess: number // hours the photo suggests, shown to the worker only
  hours: number // set by the worker when they accept; 0 until then
  addons: Addon[]
  place: Place
  km: number
  customer: [string, string, string]
  budget: number // for one hour
  fair: number // for one hour
  rate: number // for one hour, what the agents agreed
  price: number // rate x hours; 0 until the worker sets the hours
  phase: Phase
  workerId: WorkerId
  refused: WorkerId[]
  topics: Topic[]
  bids: Bid[]
  shown: number // how far the talk has come: topics first, then bids
  scouts: Scout[] // every worker the customer's agent is weighing up, best first. Send at least three
  why?: Choice // set when this job is offered to the worker
  shaken?: boolean // demo only: the handshake has been shown
  workerYes: boolean
  customerYes: boolean
  pay: Pay
  customerPaid: boolean
  moneyMissing: boolean
  stars: number // customer's rating of the worker
  customerStars: number // worker's rating of the customer
  repeat: 'no' | 'week' | 'month' | null
  mine: boolean // made by the customer signed in on this device
  photo?: string
}

export type EventKind =
  | 'booked' | 'cancelled' | 'paid' | 'review'
  | 'low_blocked' | 'unsafe_blocked' | 'best_job' | 'other_chosen' // worker
  | 'worker_found' | 'worker_no' | 'worker_cancelled' | 'none_found'
  | 'arrived' | 'finished' | 'got_rated' | 'post_stopped' | 'price_stopped' // customer

export interface FeedItem {
  id: string
  at: number // time in ms
  kind: EventKind
  jobId?: string
  amount?: number
  fair?: number
  workerId?: WorkerId
}

export interface Talk { id: string; customer: [string, string, string]; trade: Trade; status: 'talking' | 'waiting' | 'low' | 'agreed'; at: number; guess: number; place: Place; km: number; addons: Addon[]; rate: number; topics: Topic[]; stuck?: boolean; top?: boolean; breaks?: Term | 'terms'; bids: Bid[] } // breaks: the worker's condition this customer does not meet ('terms': one in his own words). top: the best customer so far, on one talk only. rate: the most this customer pays. stuck: the last topic could not be settled

export interface State {
  home: Place // where the customer's last job was, offered again next time
  skip: number // demo only: ms the clock was moved forward
  online: boolean
  me: { verified: boolean; target: number; trade: Trade; available: boolean; isNew: boolean; jobsDone: number; terms: Term[]; ownTerms: string[] }
  customers: Record<string, CustomerInfo> // by English name in the mock; use the customer id
  jobs: Job[]
  talks: Talk[] // the customers the worker's agent is talking to. Send at least two
  nearby: { workerId: WorkerId; rate: number }[] // three good workers close to the customer, top pick first, and their usual hourly price, shown before there is a job
  workerFeed: FeedItem[]
  customerFeed: FeedItem[]
}

export type StopReason = 'alone' | 'night' | 'later'

export interface JobRequest {
  trade: Trade; guess: number; addons: Addon[]; at: number; place: Place; budget: number; note: string; photo?: string
}

export type SendResult =
  | { ok: true; jobId: string }
  | { ok: false; by: 'guardian'; reasons: StopReason[] }
  | { ok: false; by: 'referee'; fair: number }

/** What an agent answers when its own person talks to it. The screens turn it into words in the right language. */
export interface AgentReply {
  kind: 'earned' | 'best' | 'no_best' | 'off' | 'on' | 'target' | 'ngo' | 'terms' // worker
    | 'draft' | 'status' | 'no_job' // customer
    | 'rating' | 'unclear'
  amount?: number // money, or the rating
  need?: number
  jobId?: string
  trade?: Trade; guess?: number; addons?: Addon[]; safety?: SafetyNote[]; at?: number; note?: string // a job made from speech
}

export interface Backend {
  get(): State
  subscribe(fn: () => void): () => void

  // talking to your own agent
  askAgent(who: 'worker' | 'customer', words: string): Promise<AgentReply>

  // customer
  readPhoto(photo: { sample?: Trade; url: string }): Promise<PhotoReading>
  quote(trade: Trade, addons: Addon[]): Quote
  reportLowOffer(amount: number, fair: number): void
  sendAgent(r: JobRequest): Promise<SendResult>
  customerAnswer(jobId: string, yes: boolean, pay?: Pay): void
  customerCancel(jobId: string): void
  customerPay(jobId: string, pay?: Pay): Promise<void> // the customer may still change how they pay
  review(jobId: string, stars: number): void
  repeat(jobId: string, every: 'no' | 'week' | 'month'): void

  // worker
  setAvailable(yes: boolean): void
  hearTerms(words: string): Promise<HeardTerms> // turns speech into conditions. Nothing is saved until setTerms
  setTerms(terms: Term[], own: string[]): void
  setUpWorker(trade: Trade, target: number): void
  workerAnswer(jobId: string, yes: boolean, hours?: number): void // hours are needed for a yes
  workerCancel(jobId: string): void
  workerArrived(jobId: string): void
  workerFinished(jobId: string): void
  rateCustomer(jobId: string, stars: number): void
  workerGotCash(jobId: string, yes: boolean): void
}
