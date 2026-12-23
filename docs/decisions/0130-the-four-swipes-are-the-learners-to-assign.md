# 0130 The four swipes are the learner's to assign

**Status.** Accepted. Recorded on 15 December 2026. Amends [0059](0059-card-turns-both-ways.md) and
[0070](0070-a-round-then-the-missed-cards.md) (up always meant Know it by heart and down always hid the card) and
[0030](0030-two-grade-study-card.md) (only the two sideways swipes could swap) and
[0095](0095-hide-card-reads-like-the-other-gestures.md) (the card's last two actions were plain text in a column,
now up above and down below the buttons).

**Context.** Since 0030 the learner could swap Missed it and Knew it between left and right. Up was always Know it by
heart and down was always Hide card. On 15 December 2026 the owner asked that all four directions can be set. A
learner who holds the phone in one hand, or who finds a swipe up awkward, should be able to put the actions where
their thumb is.

**Decision.**

- **Four actions, four directions, once each.** The actions are Missed it, Knew it, Know it by heart and Hide card.
  Each direction (left, right, up, down) carries one action and every action sits on exactly one direction. Choosing
  an action for a direction gives the direction that action had the action this one leaves, so nothing is ever left
  without a swipe and the layout is never in a state that needs an explanation.
- **Know it by heart is now Mastered** (Dominei, Lo dominé, Maîtrisé), the owner's word: a past-tense verb like Missed
  it and Knew it, short enough for a button. It is the same action (FSRS Easy, comes back much later).
- **Defaults stay.** Left Missed it, right Knew it, up Know it by heart, down Hide card. Reset to the default layout
  stays in the Swipe guide.
- **Where.** Settings › Swipe guide. All four rows open the same choice of four actions; the other actions say
  which swipe they are on now.
- **The actions sit where their swipes go.** Left and right are two pill buttons side by side; up is a line of text
  above them and down a line of text below, all centred on the card, each with the arrow of its swipe (0095). Up is in
  the accent colour and down quieter, by where they stand and not by what they carry. The names stand on the card's
  middle line, the buttons are equal, and the space above and below the buttons is equal. This was the owner's own
  sketch, after the first layout (two buttons, two texts under them) and a 2 by 2 grid did not please. A button's name
  shrinks to 17 px at most (a button's standard size) to stay on one line; if it still does not fit, the arrow of the
  button gives way, as before, and only then does a name wrap, between words. Keys belong to actions and never move:
  1 Missed it, 2 Knew it, 3 Mastered, H Hide card.
- **Up and down keep their rule.** The rule that up and down belong to the card only while its text fits (0059) is
  about the direction, so it holds whatever they carry. When the text scrolls, the action on up or down is its button
  and its key.
- **Hide card keeps asking.** A swipe that hides asks first, as its button does, on whichever direction it is
  (0070); Undo brings the card back from the side it left.
- **Per phone, not in the account.** The layout stays on the phone, as before. It changes no plan and no schedule, and a
  learner may hold two phones differently (0114 syncs only the settings that shape the plan). Replaced by
  [0551](0551-study-pronunciation-and-listen-follow-the-account.md): the layout follows the account.
- **Older saves.** A layout saved with two sides keeps them, with Know it by heart up and Hide card down as before. The
  four-way layouts from before 0030 still start at the default.
- **Hints follow.** The second and third tips of the first card name the direction of Knew it, Missed it and Know it by
  heart in the learner's layout, with the preposition each language needs ("para cima", "hacia arriba",
  "vers le haut").
- **Usage statistics.** The layout is reported as the actions of left, right, up and down ("missed,knew,known,hide");
  the Worker still accepts the two-rating form and the four-way form from before 0030. Admin › Usage names all four.

**Consequences.** One model (`lib/study/gestures.ts`: `SwipeLayout` maps each direction to an action) replaces the special
cases for up and down in the card, its labels, counter, tips and Settings. Learners who never open the Swipe guide see
nothing change. Tests: `gestures.test.ts`, `usage.test.ts`, `gestures.spec.ts` (›swipe layout).
