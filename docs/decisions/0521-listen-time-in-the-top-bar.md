# 0521 Show Listen's time in the top bar, as Study shows its plan

Accepted on 22 December 2026 and built in #408. Amends [0099](0099-listen-plays-missed-expressions-then-the-whole-catalog.md) and
[0187](0187-listen-feedback.md) on what the player shows of the place in the pass. Follows
[0050](0050-listen-on-the-phone.md) and [0071](0071-listen-plays-one-long-playlist.md).

Listen's player spent the top of its card on "Expression 1 of 2,296" and a bar. On a phone the meaning's last line
and the example then ran past the controls, and the page scrolled. A count of that size says little, and the bar for
2,296 expressions never moves. Study already puts its progress in the top bar, where it costs the card nothing.

## Decision

- The player's top bar shows the way back, a slim bar with a time at each end beneath it, Shuffle and the list.
  The bar is Study's own component (`ProgressBar`, `slim`). The line "Expression n of N" and the bar leave the card.
  The introduction shows no count either.
- The bar covers the stretch of listening the learner is in. A pass can hold the whole catalog and run for a day, so
  its total would be hours and meaningless as a bar. The pass is cut into hours; the last stretch takes up to ten
  minutes more rather than stand alone. A pass shorter than an hour is one stretch, so its total is the pass's own.
  The two times are read since the pass began: the left one is where the expression playing begins, the right one is
  where the stretch ends. In the first hour they read "12 min" and "1 h"; at 1 h 12 min they read "1 h 12 min" and
  "2 h" with the bar a fifth full. The bar starts over each hour, but the left time never goes back, so it cannot look
  like progress lost. A short pass reads "2 min" and "8 min": its own total (`listen-time.ts`).
- The times are read from the recordings' sizes (constant 64 kbps), at the chosen speed and time to think, with no
  download, so they are known for the whole pass from the first screen. They are an estimate and say so to a screen
  reader ("1 h 12 min, up to about 2 h"). They change only when an expression begins, in whole minutes, in tabular figures,
  so nothing resizes or jumps as they run. A change of speed, time to think or order recalculates them from the same
  place. They are the time of the listening, not a clock.
- The position stays for a screen reader as hidden text ("Expression 3 of 2,296"). The start screen keeps its count
  and total time. The lock screen is unchanged.
- The bar's look moves into `ProgressBar` (`slim`), so Study and Listen share it.

## Not chosen

- The total for the whole pass: it reads as a day and a bar that stays empty.
- Time beside the bar in one row: on a 320 pt phone with large text the centre of the bar leaves room for one
  time only. Beneath the bar both always fit.

## Verification

`listen-time.test.ts` builds a pass of 2,296 expressions and checks the stretches, time to think, speed, Shuffle,
jumping forward and back, a new miss and a place resumed the next day; `listen.spec.ts` checks the bar, its times and
its spoken value on twelve. Rendered on
320 to 430 pt phones, Day and Night, with large text and Portuguese. A real phone has not been used.
