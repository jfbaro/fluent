# 0134 Study keeps the answer in sight, takes a quick tap, and says what it counts

**Status.** Accepted. Recorded on 15 December 2026. Amends [0079](0079-a-welcome-your-way-and-a-guided-first-card.md)
(the second tip and the dimmed answers), [0110](0110-new-cards-go-on-while-the-next-days-have-room.md) (Keep going's
name) and [0111](0111-a-counter-for-each-gesture.md) (the counter opens Today's plan). Found by the design audit of
15 December 2026 (E01, E02, E03, E05, E07, E08, E09).

**Context.** On a 320 pt phone at 130% text, the second tip of the first card sat between the text and the buttons
and left the meaning 0 px: the learner was asked to rate an answer they could not read. On the first tip the answer
buttons were drawn at 45% opacity, which reads as disabled. A tap on Knew it within 380 ms of the meaning appearing
was dropped, because every tap in that window was taken for the second tap of a double tap; a learner who knows the
card taps early, then taps again on the next card. The counter showed counts with no total. The hide question said
"this card" while the card could be turned to its back under the sheet. Keep going did not say what it starts, and an
empty plan named two places in Settings and Library without a way to get there.

**Decision.**

- **The second tip follows the answer.** It sits in the text's own room, after the meaning and example, at the foot of
  that room when there is space (where the mockup shows it) and further down the scroll when there is not. The
  buttons keep their place and the answer keeps at least two lines in sight.
- **The answers never look disabled.** The first tip no longer dims the buttons.
- **Only the echo of a tap is ignored.** After a tap turns the card or Undo brings one back, a tap at the same place
  (within 40 px) during the turn is ignored, as before; a tap anywhere else, such as on Knew it, counts at once. Taps on
  the card itself keep the whole turn's lock. Keys were never locked.
- **The counter opens Today's plan.** The ring and the four counts are one button that opens a sheet with the plan's
  progress in words, each count by name, and a line saying that a card answered again counts again.
- **The hide question names the card**: "Hide "…"?", and says it can be restored in Library › Hidden.
- **Keep going says what it starts**: "Keep going in sets of 10", with a line that the sets go on while the days ahead
  have room and that the learner can stop at any time. It is the screen's main button; an offer stays below it.
- **An empty plan has buttons.** With new cards per day at 0 it says so and offers Adjust new cards; when cards are
  hidden it offers See hidden cards, which opens the Library at Hidden.

**Consequences.** The second tip can sit below the fold on the smallest phones, after the answer. Regressions R145 and
R146 keep the answer in sight and the quick tap counted.
