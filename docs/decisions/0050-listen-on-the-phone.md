# 0050 Listen: the expressions a learner misses most, hands-free, chosen on the phone

**Status.** Accepted, 13 December 2026, amended by [0064](0064-more-usage-statistics-and-listen-counts.md). The
list, its order and the saved place are replaced by [0071](0071-listen-plays-one-long-playlist.md), and again by
[0099](0099-listen-plays-missed-expressions-then-the-whole-catalog.md) (missed expressions first, then the whole catalog). The
locked screen's wording is amended by [0135](0135-listen-names-where-it-stopped-and-what-a-change-did.md). Adopts, with the changes below, the handoff's proposed 0026 (Listen on the
device) from `docs/listen-and-study-gestures` (ChatGPT, 12 December 2026).

**Context.** A learner wants to hear the expressions they struggle with while their hands are busy: walking, driving,
cooking. The phone already holds every rating (decision 0002). Listening shows no evidence of recall, so it must not
change what Study schedules. The owner asked that Listen be on for every learner once its recordings are published,
but only open after enough misses to make a list worth playing, with a precise, plain message before then.

**Decision.**

- **Where.** Study › More actions › Listen, and Settings › Listen for its three choices. Both appear only when the
  release has Listen recordings (`content.listen` in the manifest). Launch never reads history for Listen: the
  menu reads it when it opens, and Listen's code loads when the learner opens Listen.
- **Unlock.** Listen opens once 5 different expressions have a recent miss (Missed it, grade 1, among the first
  ratings of their last 5 rated days; Really hard ratings from before [0052](0052-two-grade-card-as-built.md) are
  grade 1 too). Before that the row is greyed out and says "Unlocks after 5 expressions you
  didn't remember · 2 of 5", in all four languages; opening /listen directly explains the rule with the same count.
  Once a list has played, Listen stays open even if later ratings bring the count under 5, so a feature the learner
  has used never disappears; with no recent miss it says so and offers Back to Study.
- **The list.** For each visible catalog card, the first rating of each of its 5 most recent rated days. Cards with
  a miss there rank by share of missed days, then misses, then the latest miss, then card ID. The 10 hardest play
  easiest first, so the hardest come last. Personal expressions and hidden cards stay out. A card whose recordings
  are missing in the learner's languages is left out, and the screen says how many.
- **Languages.** Narration in the interface language, the meaning in the Meaning language, the expression and its
  example always in English. If either language has no recordings yet, Listen names it and suggests another
  language in Settings; it never mixes languages or falls back to the device voice.
- **Privacy.** Listening saves no rating, does not change the daily plan or Progress, and sends nothing: no list,
  order, position or count leaves the phone. The only requests are for immutable recording files. Usage statistics
  (0011) pause while Listen is open, except Listen's own counts of how it is used ([0064](0064-more-usage-statistics-and-listen-counts.md)),
  and Study's card timer is held, so time in Listen is not counted as thinking time on a card.
- **Resume.** The place in the list is kept on the phone (meta `listenCheckpoint`: release, card IDs, position) when
  the learner pauses or leaves, and removed when the list ends or a new list starts. Listen offers Resume on its
  first screen. Leaving Listen, switching account or signing out stops it at once.

**Consequences.** Listen costs nothing on the server beyond file downloads. Its unlock rule depends on Study's
ratings: when the two-grade card (0030) ships, the word in the locked message becomes that card's "missed" label.
The count is read when the menu opens, so it can be one rating behind while the menu stays open.
