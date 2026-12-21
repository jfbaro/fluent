# 0485 Basic is a choice in Topics, and it starts off

Accepted on 21 December 2026. Amends [0189](0189-library-meaning.md) (which learners get basic cards, and the last
basic cards in extra rounds), [0082](0082-new-cards-at-the-learners-level.md) and [0148](0148-extra-rounds.md). Follows
[0440](0440-every-card-earns-its-place.md) and [0451](0451-general-topic-always-on.md).

**Context.** After [0440](0440-every-card-earns-its-place.md) the catalog has 876 basic cards: everyday words and
expressions that Fluent's learner already produces. Fluent is for advanced speakers, so they should not meet them unless
they ask. Until now Basic came to a learner whose level was basic, and an extra round could reach the last basic cards
even above it. The owner wants one more item in the topics list, for the basic cards, and wants it to be the only item
that starts off.

**Decision.**

- Settings › Study › Topics has a fourth switch, "Basic expressions", after the three topics. It starts off. The three
  topics stay on to start with, and General stays always on (0451).
- Basic works across the topics: a basic card is offered only when its own topic is on and Basic is on. A learner who
  turns Operations off and Basic on gets no basic Operations cards.
- With Basic off, no basic card is chosen as a new card: not in the daily plan, not in Learn 10 more, and not in
  Listen's list after the missed expressions. This includes a learner whose level is basic, who then gets medium cards
  until they turn Basic on. Reviews of basic cards already studied do not change, and the Library still holds every
  card.
- With Basic on, at least one new card in ten is basic, more for a learner at basic level (the bell of 0082 decides).
  The floor of 10% only makes the switch visible to an advanced learner. It is `NEW_CARD_RULES.basicFloor`.
- The choice travels with the other settings in the account, like the topics. A phone or a backup from before this
  change saved no Basic, so it stays off there. Anyone who saved nothing gets the defaults.
- The value in Settings › Study counts the choices: "3 of 4" to start.

**Consequences.** Learners already placed at basic level stop getting basic cards until they turn the switch on, which is
the owner's rule. The strict rule also means the last basic cards are no longer reachable in an extra round while Basic is
off; with 2,146 cards above basic that does not strand anyone. No release, catalog or migration change. The text is in
English, Brazilian Portuguese, Spanish and French.

**Budgets.** The choice and its checks add about 0.3 KB to the learner scripts and 54 bytes to the service worker,
which takes the topic list along with the clip references it reads from the catalog module. Learner scripts go from 213.5 to 213.75 KB and the service worker from 12.15 to
12.2 KB gzipped.
