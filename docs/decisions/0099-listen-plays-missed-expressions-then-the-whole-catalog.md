# 0099 Listen plays the missed expressions first, then the whole catalog, with Shuffle and a new speed at once

**Status.** Accepted, 14 December 2026. The owner chose "Erradas, depois o catálogo todo" on the proposal "Ouvir:
lista incompleta, embaralhar e playlist de 1 hora". Changes [0071](0071-listen-plays-one-long-playlist.md) (what a
pass holds, its order and its saved place, how far ahead it downloads) and
[0051](0051-listen-plays-one-recording.md) (a new speed waited for the next expression). Listen still opens after 5
recent misses ([0050](0050-listen-on-the-phone.md)). Amended by
[0135](0135-listen-names-where-it-stopped-and-what-a-change-did.md): Shuffle says what it did, and the saved place
names its expression.

**Context.** On staging the owner missed many expressions in Study and Listen played few of them. Two causes:

- Catalog v10 has 760 cards without a recorded meaning in Portuguese and Spanish (0086), and Listen leaves out a card
  without its Meaning language clip. New cards come from the very difficult band first (0082), where 65% of the first
  cards were unrecorded, so most misses were left out. When all of them were, Listen said "Recordings in Portuguese
  aren't available yet", which was wrong. The recordings are paid for in decision 0098.
- A list of only recent misses is short for someone who studies a little, and grows slowly: it takes weeks to reach
  an hour of listening.

The owner wants an hour or more of listening without a break, the most missed expressions first, the very difficult
and difficult ones in a random order before easier ones come in after about 30%, a Shuffle choice, and something that
works both for someone who listens once a week and for someone who listens on every drive home. The owner also found
that a new speed only applied from the next recording.

**Decision.**

- **A pass has two parts.** First the missed expressions not heard since their latest miss: every visible catalog
  card with a recent miss, by the measure of 0050, hardest first. Then the whole catalog, in an order drawn for the
  pass. A card in the first part is not repeated in the second. Hidden cards, personal expressions, cards outside the
  learner's topics and cards whose latest rating is Know it by heart stay out of both parts. A card without all of its
  recordings in the chosen languages is left out; Listen says how many missed expressions that leaves out.
- **The catalog order.** Very difficult and difficult cards come in an order the pass's seed fixes, and the first 30%
  of the catalog part holds only them. From there medium, basic and ungraded cards come in, in their own seeded
  order, their share growing steadily from none to all by the end of the pass: the number played by a point x of the
  part (0 to 1) is their total times ((x - 0.3) / 0.7)². With catalog v10 (718 very difficult, 1,321 difficult, 847
  medium, 346 basic) that is about one easier card in 13 just after 30%, one in two at about 63%, and almost only
  easier cards in the last few percent. The
  order is worked out over every eligible card, so it stays the same when one is hidden or learned.
- **Missed again, back to the front.** The phone keeps when each expression was last heard or passed. A missed
  expression heard after its latest miss leaves the first part and waits for its turn in the catalog. Missed again in
  Study, it is back at the front, even if this pass already played it.
- **Shuffle.** Listen's choices gain "Missed expressions: Hardest first | Shuffle", saved per account
  (`listenShuffle`, off by default). Shuffle plays the first part in an order the pass's seed fixes; the catalog part
  is unchanged. The player has a Shuffle button in its top bar (pressed when on). Changed while a pass plays, the
  expressions left take the new order from the next expression, like a changed wait; the list sheet shows it at once.
  If the new order cannot be prepared because there is no connection, the pass plays on in its old order.
- **Its place.** The place in meta `listenPass` is now: the pass's seed, when it began, when each expression was last
  heard (kept from pass to pass) and the expression playing. Opening Listen again builds the pass from it: what was
  heard after the pass began has played, missed expressions not heard since come next, after the expression that was
  playing. A place saved before this decision starts a new pass. Start from the beginning forgets it all, so every
  recent miss is at the front again. At the end of a pass the next one begins by itself with a new seed.
- **A new speed applies at once.** The playing block is laid out again at the new speed from the same script and
  plays on from the same moment (the same piece, at the same share of it), playing or paused as it was; what was
  heard of it stays heard. "From the next expression" is shown only for the wait, guidance and Shuffle. While a block
  is being built or loaded, the speed still applies from the next expression.
- **How far ahead it downloads.** Up to 150 expressions ahead, about an hour, where mobile data may be used, and 20
  where it may not. A pass of the whole catalog would otherwise download about 250 MB in Portuguese. What was
  downloaded for the playing order is not asked for again at each expression; a group that could not all be fetched
  is tried again at the next one.
- **The list sheet** shows the 20 expressions before the one playing and the 100 after it, then "N more after these",
  so it opens at once with thousands of expressions.
- **The first screen** shows the whole pass (for example "3,104 expressions · About 25 h") and how many missed expressions
  play before the catalog, or "No missed expressions waiting: the catalog plays on." The "No recent misses" screen is
  gone: once Listen is open there is always the catalog.
- **Counts (0064).** `setting.listenShuffle`: Shuffle switched. Nothing else changes; no expression, position or
  order leaves the phone.

**Consequences.**

- Someone who listens once a week to 12 new misses hears them first (about 6 minutes) and then carries on through the
  catalog from where they stopped. Someone who listens 35 minutes a day (about 75 expressions) hears the day's misses
  first; easier cards start coming in around day 13, and a whole pass takes about 41 days. Someone who has just
  unlocked Listen with 5 misses hears about 2 minutes of them, then hours of catalog. Estimated from the track lengths
  of 0071 (about 24 s Minimal, 31 s Guided), not measured.
- Listen now plays expressions the learner has not studied yet. That is what the owner chose: it never changes the
  daily plan, Progress or any rating.
- The saved place grows to about one entry per expression heard, about 100 KB for the whole catalog, written on the
  phone at each expression. Not measured on a phone.
- Size: the new order, Shuffle and the speed switch add 2.8 KB (gzipped) of script, almost all in Listen's own
  chunks that load only when Listen opens, and 35 bytes of styles. The budgets this needed (learner scripts 164 KB,
  styles 11.5 KB) were set by 0106, which measured this change in. With 0097, 0100, 0101 and 0106 also on main,
  every learner script together is 162.6 KB and styles 11.0 KB; a phone loads 116.5 KB before the first card (budget
  120 KB).
- Over weeks the phone keeps the recordings of every expression heard, up to about 250 MB in Portuguese for the whole
  catalog.
- The intro still says "Let's practice a few expressions you've found difficult". It is true of the first part and of
  the very difficult cards that open the catalog part, so no new recording is needed.
