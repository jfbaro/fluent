# 0127 The card turns like a coin again, on a tap only

**Status.** Accepted. Recorded on 15 December 2026. Supersedes [0100](0100-the-face-flies-up.md) for the motion of a
turn between the faces. Restores the coin of [0021](0021-card-turns-over.md) and [0059](0059-card-turns-both-ways.md)
and the rule of [0072](0072-swipes-slide-away.md): only a tap turns like a coin, every swipe slides. Amends
[0079](0079-a-welcome-your-way-and-a-guided-first-card.md) (how the welcome's card turns). What 0100 took away stays
away: there is no Coin animations switch.

**Context.** On 14 December 2026 the owner called a coin spin "kinda useless" and 0100 replaced the card's turn with
words that fly up. On 15 December the owner said the spin they meant was the small dots that rise to the study
counter, not the card, and asked for the card's coin turn back, on the study card and on the welcome's card, and as
smooth as possible, above 60 frames a second.

**Decision.**

- **A tap, Space or Enter, or Show meaning turns the card over like a coin**, as before 0100: the face being left
  turns away to edge-on in 190 ms, and the other face turns in from the other edge in 190 ms. To the back it turns
  toward the right, back to the front toward the left. The card moves back as far as its near edge comes forward, so
  it never grows past its place.
- **Swipes, buttons and keys that rate or hide slide the card away**, as 0072 says. A swipe never turns the card.
- **The welcome's card to try turns the same way**, from the same numbers (`turnInPlace` in `lib/study/card-turn.ts`): the
  card turns to edge-on, the face changes while it cannot be seen, and it turns in again.
- **Reduce Motion** cross-fades the two faces where they are, in 140 ms, as it did under 0100.
- **No Coin animations switch.** 0100 took it from Settings and nothing brings it back: every learner gets the same
  turn. The counters `coin.turnedOn` and `coin.turnedOff` stay uncounted.
- **Kept fast on purpose.** One `transform` (perspective, depth and rotation together) and `opacity` only, so the
  turn runs on the compositor and never lays out. Nothing is read from the page while it moves: the card's size is
  read once, as the turn starts.
- The motion values are tokens again: `--card-perspective` and `--ease-land` come back beside `--dur-turn`;
  `--dur-face-in` and `--face-lift` are gone. `--face-rise` stays, for the lines that change when Translate is used
  (0118).
- The small dots that rise to the study counter are not part of this decision.

**Consequences.** A tap looks like turning a card over, and a rating looks like sending a card away, so the two never
look alike. The study renders at rest do not change, so the link preview image does not either. The Settings mockups
still show the Coin animations row; for that list, renders 12 and 36 win.
