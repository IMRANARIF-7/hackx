# Poori Dihari: connecting the backend

## Already connected
`phone-app/src/backend/server.ts` is that file for this repo's backend: it reads `GET /app/state` from `backend/phone_app.py` once a second. `npm run connected` builds the app with it into `frontend/connected.html`. `npm run build` still makes the scripted version. The rest of this page explains the contract.

## Start here
1. `phone-app/src/backend/types.ts` is the contract: `State` is everything the screens read, `Backend` is everything they call.
2. `phone-app/src/backend/mock.ts` fulfils it with scripted answers. Write a new file that exports `backend`, `workerById`, `ADDONS`, `safetyFor`, `usualFor` and `isSample` (demo only: return `false`), and change the imports from `backend/mock`.
3. After any server push, replace the state object and call the subscribers. Every open screen updates.

| Feature | Call | Mock behaviour to replace |
|---|---|---|
| Photo to job | `readPhoto` | Only knows the six samples. For a real photo it says "not sure" and the customer picks |
| Fair price | `quote` | For one hour. Sample rates and multipliers |
| How long it takes | `workerAnswer(id, true, hours)` | The worker decides. Total = agreed hourly price x hours, then the customer says yes with `customerAnswer` |
| When | `JobRequest.at` | Any day and minute, in ms. No fixed slots |
| Referee | `sendAgent`, `reportLowOffer` | Refuses anything below `quote().total` |
| Guardian | `sendAgent` | Looks for a few words such as "akele", "raat", "baad" |
| Agents | state: `jobs[].bids`, `talks` | Scripted four-step bargaining |
| Customer ratings | `rateCustomer`, state: `customers` | Sample ratings, keyed by name. Use the customer id. Only workers may see these: never send a customer their own stars |
| Talking to the agent | `askAgent` | Looks for a few words. The real model should return the same `AgentReply` |
| Worker's own conditions ("shartein") | `hearTerms(words, now, only?)`, `setTerms(terms)`, state: `me.terms` | Four answers: `slots` (morning, noon, evening), `minRate`, `maxKm` and `also` (other work he will do), plus `own` for anything else he said in his own words. A job breaks a term as `kind`, `when`, `far` or `pay` (see `phone-app/src/backend/terms.ts`), and the agent must turn it down. His lowest pay is private: never put it in a message to the customer or their agent |
| Worker's calendar | state: `jobs` | Shows every booked, running and finished job on its day (`at`, `hours`). Nothing extra to send |
| Wallet payment | `customerPay` | Waits, then says paid. No money moves |

`phone-app/src/config.ts` holds the sign-in switch and the placeholder phone numbers. `phone-app/src/i18n.ts` holds every word, in all three languages.
`backend.demo` and the "Test:" links exist only for the demo. Remove them before real use.

## Reading aloud

The speaker button reads every line on the page (`phone-app/src/ui/speech.ts`). A new `best_job` item in `workerFeed` is announced aloud on its own ("Behtareen kaam muyassar. Karna hai?"), so send it once per offer. Tapping it opens the job (`phone-app/src/worker/Offer.tsx`): the agent tells the job, asks for the hours, repeats the total and asks for a yes, by voice or by tap, then calls `workerAnswer(jobId, yes, hours)`. Hours, yes and no are understood on the phone (`phone-app/src/worker/hear.ts`, in Urdu, Hindi or English letters); any other words go to `askAgent`. Browsers allow this only after the person has touched the page once; a real phone notification needs push from your side. It uses the device's Urdu voice; without one, a Hindi or English voice reads the same words in Roman Urdu.

## Payment

`Job.pay` is `cash`, `easypaisa` or `jazzcash`. The customer can still change it when paying: `customerPay(id, pay)`. Real wallet payment is not connected.

## Address

`Job.place` has an area, a written detail and, when the customer shares it, a GPS pin. Send the worker only the area until the job is booked. The map in `phone-app/src/ui/AreaMap.tsx` is a drawing of nine Lahore areas, not live map data.

## The agents' conversation

`phone-app/src/ui/Bazaar.tsx` acts out `Job.topics` (time, place, work, trust) and then `Job.bids`, up to `Job.shown`. Add one to `shown` about every 2 seconds and leave about 2.4 seconds after the last bid before `phase` becomes `offer`, or the handshake is missed. The words on screen are made from the job's own data, so the backend sends facts, not sentences.

## The live list of people the agent is talking to

Both phones show the same kind of list: `talking`, `waiting`, then the winner. The worker sees one reason for every other customer. The customer sees what each worker asks for an hour (`Scout.rate`) and one highlighted **top pick** (`status: 'best'`), without reasons. The worker's list is `talks`; the customer's is `Job.scouts` (workers, best first). Send at least three workers and two customers. The worker's home screen shows the first two, with each customer's hourly price, and highlights the one `Talk` with `top: true` as the **top pick**. Keep it among those two. The speaker on the agent's card reads that one aloud. Before the customer has a job, the list shows `nearby`. `scoutsFor` in `mock.ts` compares price asked, distance and stars with a simple rule.

## Why this job

When a job is offered to the worker, send `Job.why`: `yes` is what made it the best (`pay`, `near`, `free`, `trust`) and `others` lists every other customer the agent talked to with the one reason it said no (`busy`, `pay`, `far`, `stars`). Each open conversation is a `Talk`. Its screen plays `topics` and `bids` from the start each time it is opened, then shows the other agent checking with its customer, so send everything said so far. `choose` in `mock.ts` is a simple scoring rule that the real agent replaces.

The microphone uses the browser's own speech recognition: Chrome, over https (or a local file, where Chrome asks each time), with internet. Host the app on https.
