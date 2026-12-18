# 0082 New cards at the learner's level: an Elo placement from the top, a bell of bands, topics to choose

**Current scope.** The 3% basic floor is superseded by [0189](0189-library-meaning.md). Above Basic, routine
selection excludes basic cards. Voluntary rounds can reach the last ones when other choices run out
([0148](0148-extra-rounds.md)).

**Status.** Accepted. Recorded on 14 December 2026. Amends [0070](0070-a-round-then-the-missed-cards.md) (the order of
new cards: the hardest no longer come early by rule) and [0035](0035-fsrs-on-the-phone.md) (which new cards come).

**Context.** Catalog v10 grades every expression in four bands (`difficulty`: basic 292, medium 781, difficult 1,316,
very difficult 718) and gives each a topic (`editorial_track`: general_professional 2,493, specialized_industry 510,
specialized_business_legal 104). Fluent showed every learner the same mix of new cards, whatever they already knew:
a C2 executive spent days on phrases they use daily, and a B2 learner met a wall of rare idioms. The owner asked for
a proven, dependency-free adaptive test that picks only the new cards, while the spaced-repetition scheduler alone
keeps deciding when cards come back.

**Decision.**

- **One number for the learner's level.** The one-parameter IRT (Rasch) model, fitted one answer at a time, which is
  the Elo update used for computerized adaptive testing and for chess: each band has an anchor (basic 1000, medium
  1250, difficult 1500, very difficult 1750), the chance of knowing a card is `1 / (1 + 10 ** ((anchor - rating) / 400))`,
  and each first answer moves the rating by `K * (outcome - chance)`, kept between 850 and 1950.
- **Only a card's first answer counts.** The rating moves when a card with no memory state is rated: Knew it and Know
  it by heart count 1, Missed it 0. Fluent has no Hard (0030); a 2 would count 0.5. Reviews, relearning and every later
  rating never move it, and FSRS schedules every card exactly as before. Personal expressions and ungraded cards
  leave it alone.
- **Placement from the top.** Every learner starts at 1750 (very difficult) with no cards rated, and comes down
  quickly: K is 160 for the first 10 first answers, 64 until 25, then 32. During those 10 cards new cards come from
  the general topic only, so supply-chain or legal jargon does not skew the placement; a learner who turned General off
  is placed on the topics they chose. Someone who misses most of them lands on difficult or medium within the 10.
- **A weekly look again.** When 7 days or more have passed since the last calibration, the next 5 first answers use
  K 64, so a learner who has improved climbs faster; the window's start is the new calibration time.
- **Bands from a bell.** Each new card draws a band with weights `exp(-0.5 * ((anchor - rating) / 180) ** 2)`, made to
  add up to 1, with basic held at 3% at least (the other bands scaled down to make room), a quiet check for gaps.
  Then it takes the next card of that band in the learner's own order (0070's seeded shuffle, priority 1 before
  priority 2, not the category just shown when another can come). A band with nothing left gives way to the nearest
  band that has cards, the likelier of two at the same distance first, then to ungraded cards.
- **Adaptive within a session.** The draws are seeded by the account and the number of first answers, so a plan made
  again gives the same cards, and each first answer that moves the level chooses again the plan's new cards not yet
  shown. The plan keeps its length, its count and Learn 10 more (0057).
- **Kept on the phone.** The level (`rating`, `cardsRated`, `recalibrationRemaining`, `lastCalibratedAt`) is the
  account database's meta record `level`, written in the same transaction as the rating, so Undo puts it back with the
  card. It never leaves the phone (0002). A learner without one (who studied before this, or restored a backup, which
  drops it) gets it worked out once from the saved ratings, oldest first.
- **What the learner sees.** Progress shows "Your level" under the estimate: "Finding your level: 3 of 10 new cards"
  while placing, then "New cards follow your level", with Basic, Medium, Difficult or Very difficult from 1125, 1375
  and 1625 up. Settings › Study › Topics switches General executive, Supply chain & operations and Contracts & legal;
  the last one on cannot be turned off. Both show only when the catalog has grades and topics. Every word is in the
  four languages. `setting.topics` counts a change of topics in usage statistics; the level itself is never counted.
- **The catalog.** `tools/catalog/build-content.mjs` reads the four bands (and the earlier Portuguese and English
  names) into `CardRecord.d` 1 to 4 and the topic into `CardRecord.k` (absent for general), and reads catalog v10's
  `basic_optional` tier as everyday. Catalog v10 itself comes in with its recordings, from the audio work.

**Consequences.** Simulated on catalog v10 with learners of known ability (20 each), the level after 25 cards shows
the right band for 75% to 100% of them, and from then on half to two thirds of their new cards are at their level and
nearly all the rest one band away; a C2 learner still meets about 3% basic ones. Choosing 10 new cards takes about
0.02 ms once the catalog is sorted for the learner, which takes a few milliseconds once a session. Until catalog v10 is published every card is ungraded, so new cards
come in the shuffled order of 0070 without its hard-early rule, and neither the level nor Topics shows. The level, the
choice and the Topics screen add about 2.2 KB gzipped to the scripts a launch loads (110.0 to 112.2 KB of 120 on a
phone in French, the largest language of decision 0083); the Topics screen loads only when opened. All the learner's
scripts grow from 151.4 to 154.7 KB, so their budget goes from 152 to 156 KB (`tools/quality/budgets.json`).
