# 0100 A turn flies the words up instead of turning a coin

**Status.** Superseded by [0127](0127-the-card-turns-like-a-coin-again.md) for the motion of a turn (the owner meant
the small dots that rise to the counter, not the card); its removal of the Coin animations switch stands. Was:
accepted. Recorded on 14 December 2026. Replaces the motion of [0021](0021-card-turns-over.md) (the card
turns over like a coin), the Motion and Coin animations rules of [0059](0059-card-turns-both-ways.md) for the turn
between the faces, and the turn rule of [0072](0072-swipes-slide-away.md). What a turn does and when it happens stay
as they are. Amends [0003](0003-mockups-are-the-visual-authority.md) (Settings mockups 12 and 36) and
[0079](0079-a-welcome-your-way-and-a-guided-first-card.md) (how the welcome's card turns).

**Context.** On 14 December 2026 the owner studied on an iPhone, found the coin turn "kinda useless" and asked for
the motion to fly up and fade away instead.

**Decision.**

- **A tap, Space or Enter, or Show meaning flies the words up.** The words of the face being left fly up 96 px and
  fade, speeding up as they go, in 220 ms. The other face's words rise 24 px into their place and fade in, in the
  last 180 ms of the 380 ms turn. Both ways, front to back and back to front, the words leave upward.
- **The card and its buttons stay still.** Only the words move, inside the card, which clips them at its edge. A turn
  never looks like Know it by heart, where the whole card leaves upward.
- **Coin animations is gone** from Settings › Study, with its string in the four languages. Every learner gets the
  same turn; a saved choice for the switch is left behind. Its counters, `coin.turnedOn` and `coin.turnedOff`, are no
  longer counted (`COUNTER_NOTES` says so).
- **The welcome's card to try turns the same way**, with the same code (`swapFaces` in `lib/study/card-turn.ts`).
- **Reduce Motion** cross-fades the two faces where they are, in 140 ms. Ratings, hides and Undo still slide as 0072
  says.
- Only transform and opacity move. The motion values are tokens: `--dur-turn`, `--dur-face-in`, `--face-lift` and
  `--face-rise`; `--card-perspective`, `--card-slide` and `--ease-land` are gone.

**Consequences.** A turn is quieter and the eye stays where the text is. The learner loses a switch they no longer
need. The Settings mockups still show the Coin animations row; for that list, renders 12 and 36 win. The study
renders at rest do not change, so the link preview image does not either.
