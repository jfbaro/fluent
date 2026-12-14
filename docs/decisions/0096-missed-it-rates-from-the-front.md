# 0096 Missed it rates from the front

**Status.** Accepted. Recorded on 14 December 2026. Supersedes one rule of
[0070](0070-a-round-then-the-missed-cards.md) (Missed it on a front not turned yet turned the card to its meaning
first), and with it that rule's amendment of [0059](0059-card-turns-both-ways.md) and its place in
[0072](0072-swipes-slide-away.md) (the only coin a swipe started).

**Context.** Since 0070, Missed it on a front not turned yet did not rate. A swipe left said "Release to see the
meaning" and turned the card over, and so did the Missed it button and key 1; only a second Missed it rated. The aim
was that a missed card never left before its meaning had been read. On 14 December 2026 the owner studied on an
iPhone and found that Missed it did not work before the card was turned, while Knew it and Know it by heart did: the
same swipe, button and key acted one way for two ratings and another for the third.

**Decision.**

- **Missed it rates from either face**, by swipe, button or key 1, as Knew it and Know it by heart do. The card slides
  away to the side of the swipe, the toast offers Undo, and Undo brings the card back on its front.
- **The swipe's label says "Release to rate"** for every rating on both faces. "Release to see the meaning" is gone
  from the four languages.
- **A turn between the faces comes only from a tap, Space or Enter, or Show meaning.** A swipe never turns the card,
  so the turn that carried on from where the finger left the card, and the swipe's option for it, are removed.
- **The rest of 0070 stays.** A card missed today, from either face, comes back after the round, spaced and at most
  3 times a day, so its meaning can be read on a later look the same day. A learner who wants the meaning before
  rating taps the card first, as the first card's tip says.

**Consequences.** A card missed from the front can leave before its meaning was read, the risk 0070 named; it comes
back later that day, and the learner chooses when to look. On the guided first card (0079) a Missed it on the front now
rates, as Knew it on the front already did, so the tips move on to Know it by heart. The counters `reveal.swipe`,
`reveal.button` and `reveal.key` no longer count a Missed it on the front; `reveal.swipe` is no longer counted at all
(`COUNTER_NOTES` says so). The learner's scripts get smaller: the code for the turn from under the finger is gone.
