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

**Type.** Gabarito for Latin letters and all numbers, Noto Nastaliq Urdu for Urdu (line height near 2). All sizes are tokens at the top of `src/styles.css`; nothing else sets a text size without a reason.
| Level | Latin | Urdu | Used for |
|---|---|---|---|
| Amount | 28 bold | 25 | the one price that matters on a screen |
| H1 | 24 bold | 22 | screen title, one per screen |
| H2 | 18 semibold | 17 | section title |
| H3 | 16 semibold | 15 | card title, news title, buttons |
| Body | 14 regular | 14 | reading text |
| Small | 12 | 12.5 | dates, places, helper text |
| Tab | 11 | 11.5 | bottom navigation |

**Actions.** 44px is the tallest a button may be. No hover states: this is an app, so only pressed states exist.

**Navigation.** A floating white pill, 60px high. Line icon when idle, filled brick icon when active. Icons are Solar by 480 Design (CC BY 4.0).

**News.** Newest story as a large picture, then rows with a square picture. One-line title, two-line description, calendar and date.

**Backdrop.** `src/ui/Lahore.tsx`: morning street for the worker, lit windows in the evening for the customer.

**The AI.** Blue to violet to rose (`--ai`) belongs to the agent and nothing else: the panel on both home screens, the mic, the chat, the agent's screen. The agents are modelled avatars with a pearl helmet and glass visor (`src/ui/Avatar.tsx`): green work vest for the worker's, amber jacket for the customer's. No cartoon props.

**Cards.** Hunar Card: dark brick gradient with a warm light from the top corner. Customer Card: the same card in plum. Both carry the mark, a ring with one green dot where the last job closes the day.

**People.** 3D avatars from Microsoft Fluent Emoji (MIT), in `src/assets/people`. Replace a file to change a person.

**Rules**
- One question per screen. One main button, always at the bottom.
- Yes is a green tick on the wide side, no is a cross on the narrow side. Never swapped.
- Every trade, time, extra and warning has a drawing. Words support the picture, not the other way round.
- The listen button sits at the end of the title row, or beside the pay on a job offer.
- All layout uses logical properties, so Urdu mirrors fully; the ring fills right to left.
- Motion only reports a change. The one big moment is the ring closing.
