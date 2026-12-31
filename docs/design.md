# Design

**Idea:** the day is a ring. Each confirmed job is a green arc; the gap is what is still missing. "Poori dihari" is the ring closing.

**Colour.** Yellow field = worker. Brick field = customer. A person can tell whose phone it is from across a room.
| Token | Value | Job |
|---|---|---|
| brick | #A5371B | customer field, main button, refusals |
| sun, clay | #FFD467, #DE8F70 | the worker's and the customer's home screens |
| yellow | #FFC42E | listen, steppers, the customer's agent |
| green | #17804A | money earned, yes, agreed, the worker's agent. Nothing else |
| ink | #2B1610 | text |
| mist | #F4F3F5 | quiet surfaces |

**Type.** Gabarito for Latin letters and all numbers, Noto Nastaliq Urdu for Urdu (line height near 2). All sizes are tokens at the top of `phone-app/src/styles.css`; nothing else sets a text size without a reason. The simple screens in `phone-app/src/simple.css` make text and buttons larger again.

**Actions.** Nothing to tap is smaller than 44px, and the main answer is about 88px high. No hover states: this is an app, so only pressed states exist.

**Navigation.** Three large picture buttons on the home screen: work, speak and more. Everything else has one back button. Icons are Solar by 480 Design (CC BY 4.0).

**News.** Newest story as a large picture, then rows with a square picture. One-line title, two-line description, calendar and date.

**Backdrop.** `phone-app/src/ui/Lahore.tsx`: morning street for the worker, lit windows in the evening for the customer.

**The AI.** Blue to violet to rose (`--ai`) belongs to the agent and nothing else: the mic, the chat, the agent's screen. The agents are modelled avatars with a pearl helmet and glass visor (`phone-app/src/ui/Avatar.tsx`): green work vest for the worker's, amber jacket for the customer's. No cartoon props.

**Cards.** Hunar Card: dark brick gradient with a warm light from the top corner. Customer Card: the same card in plum. Both carry the mark, a ring with one green dot where the last job closes the day.

**People.** 3D avatars from Microsoft Fluent Emoji (MIT), in `phone-app/src/assets/people`. Replace a file to change a person.

**Rules**
- One question per screen. One main button, always at the bottom.
- Yes is a green tick on the wide side, no is a cross on the narrow side. Never swapped.
- Every trade, time, extra and warning has a drawing. Words support the picture, not the other way round.
- The listen button sits at the end of the title row, or beside the pay on a job offer.
- All layout uses logical properties, so Urdu mirrors fully; the ring fills right to left.
- Motion only reports a change. The one big moment is the ring closing.
