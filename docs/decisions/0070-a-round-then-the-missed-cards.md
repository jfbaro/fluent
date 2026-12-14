# 0070 A round first, then the missed cards; every answer counts; a shuffled catalog; Hide on swipe down

**Status.** Accepted. The hardest-early rule is superseded by [0082](0082-new-cards-at-the-learners-level.md): new
cards now come at the learner's level. The rule that Missed it on a front not turned yet shows the meaning first is
superseded by [0096](0096-missed-it-rates-from-the-front.md): Missed it now rates from either face. Amends [0057](0057-studying-never-stops-to-wait.md) (when a missed card comes back, and what
the count counts), [0059](0059-card-turns-both-ways.md) (down hides the card, and Missed it on a front not turned yet
shows the meaning first), [0035](0035-fsrs-on-the-phone.md) (the order of new cards) and
[0003](0003-mockups-are-the-visual-authority.md) (the swipe guide mockup has no row for down; render 16 shows it). The count at the top is amended by [0110](0110-new-cards-go-on-while-the-next-days-have-room.md) and [0111](0111-a-counter-for-each-gesture.md).

**Context.** On 13 December 2026 the owner studied generation 6 on an iPhone and found that the same expressions came
back too often and that the count at the top still did not move. Both came from rules of 0057:

- A missed card came back as soon as nothing else was left, with no other cards between, sometimes twice in a row,
  and as often as it was missed. With 10 new cards, about 70% missed, a session showed 22 to 28 cards and one card
  up to 5 times in under 5 minutes.
- Rated from the front (0059), Missed it sent the card away before its meaning had been read, so it came back still
  unknown.
- The count counted only cards finished for today: Knew it and Know it by heart. New cards are mostly missed, so the
  count and its ring stayed at 0, and an empty ring shows nothing (0057).
- New cards came in the file's order, priority then row: 41 cards about meetings, then 94 about leadership, with near
  synonyms side by side ("keep me posted", "keep me in the loop"), the same easy ones first for everyone.

What proven systems do: Anki shows learning cards early only within a 20-minute learn-ahead limit, offers a random
order for new cards and buries siblings to the next day; SuperMemo's SM-2 repeats the items scored below 4 at the end
of the session; the FSRS guidance is one same-day learning step of 10 to 30 minutes. Research on successive relearning
(Rawson and Dunlosky) finds one correct recall per session, then more sessions on later days, the efficient path, and
Kornell (2009) found spacing within one large stack better than small stacks for 90% of learners.

**Decision.**

- **A round first.** Every card of the day comes once: learning steps left from an earlier day, due reviews, then new
  cards. A card missed today comes back only after that round.
- **Then the missed cards, spaced and shuffled.** A missed card waits until 4 other cards were shown since it
  (`returnGap`), or as many as can come between when fewer are left, and never comes twice in a row. Among those that
  may come, the order is shuffled for the day. Its learning step falling due (10 minutes) also lets it come. A missed
  card that is the only one left waits for a later visit: All done says when its step is due, and it comes back then.
- **At most 3 times a day.** A card shows at most 3 times a day (`maxShowsPerDay`). Still missed, it comes back the
  next day, as FSRS already has it in learning.
- **Missed it on a front not turned yet turns the card to its meaning** instead of rating it, from a swipe (the turn
  carries on from where the finger left the card), the button or key 1. The swipe's label says "Release to see the
  meaning". The next Missed it rates. Knew it and Know it by heart still rate from the front.
- **Every answer counts.** The count says how many cards of today's plan were answered today, whatever the rating, and
  the ring fills with it. Beside it, a small number with a circling arrow says how many missed cards come back today;
  All done shows only when none is left to come now. A same-day replan keeps the cards answered today.
- **A shuffled catalog for each learner.** New catalog cards come in an order of the learner's own: shuffled with the
  account as the seed (a 32-bit hash of the account and the card id), so it is the same on every visit, release and
  device, every card comes exactly once, and a card added later takes a random place without moving the others.
  Priority 1 still comes before priority 2. Two cards of one category never come one after the other while another
  category can go between. Personal expressions still come first.
- **The hardest early.** The catalog may grade difficulty in an optional column named `difficulty` or `dificuldade`
  (Médio, Difícil, Muito difícil, read without case or accents; English medium, hard, very hard also work). Every third
  of a learner's first 30 new cards is a very hard one, or a hard one when those run out, so the first sessions show
  real progress. Without the column, nothing changes but the shuffle.
- **Down hides the card**, from either face, as Hide card does: it asks first unless the learner chose "Don't ask me
  again", while the card waits where the swipe took it; Cancel brings it back. Like up, down is the card's only while
  its text fits. Settings › Swipe guide lists it, and the "Two ratings now" note says it.
- **Usage statistics.** `swipe.down` counts hides made with a swipe; `reveal.swipe`, `reveal.button` and `reveal.key`
  also count a Missed it that turned the card. The plan count in usage statistics (`planDone`) now counts answered
  cards.

**Consequences.** A session of 10 new cards ends after at most 30 cards, and usually after about 20. A missed card
gets one more look in the session, with other cards between, and its next day does the rest. Learners who already
studied keep their history; only the order of cards never seen changes. A card hidden by mistake with a swipe down is one
Undo away. The gap and the daily most are settings in `SCHEDULER_DEFAULTS`, so they can change
without touching the code that uses them. The scheduling, the shuffled order and the new swipe add about 2 KB gzipped
to the scripts a launch loads (117 to 119 KB with decision 0072), all needed before the first card, so that budget
goes from 118 to 120 KB and the budget for all the learner's scripts from 136 to 138 KB
(`tools/quality/budgets.json`).
