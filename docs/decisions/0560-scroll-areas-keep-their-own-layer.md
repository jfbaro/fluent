# 0560 Scroll areas keep their own layer, and the Safari frame numbers are read against a floor

Accepted on 22 December 2026, at the owner's question about the weak Safari numbers of the Full: card release 50 to 86%
of frames on time, Library scroll 63%, card drag 90 to 97%, against 94 to 100% in Chrome with a 4x slower processor.
Refines [0025](0025-quality-and-security-checks.md) in what the frame report means. It changes no gesture, motion, look or copy: [0059](0059-card-turns-both-ways.md),
[0072](0072-swipes-slide-away.md), [0127](0127-the-card-turns-like-a-coin-again.md) and
[0470](0470-the-card-moves-itself-and-comes-up-from-the-stack.md) stand as they are.

## What the numbers were

The Safari row of `npm run test:perf` is Playwright's WebKit on a Linux runner. It draws in software and has no touch.
The protocol already says it does not measure native feel. Nobody had said how much of a low number was the runner's.
Measured on 22 December 2026 on four cores, Playwright 1.66.1, WebKit 27.2 (revision 2388), every figure from the same
machine and the same minute of the same day:

- **A page with nothing of Fluent in it** loses frames there as well. One blank card with the app's Day shadow flying
  across it: 94% on time, worst frame 62 ms. The same card without the shadow: 99.5%. A plain list of 3,000 rows
  scrolled one step a frame: 100%. In Chrome all three are 100%.
- **Every scroll area of the app repainted the whole surface, shadow included, on every scrolled frame.** Scrolling the
  Library by script, one step a frame: 70 ms a frame (median), no frame on time, whatever the step (1, 40, 100 or 210 px)
  and with every row hidden. Settings, a scroll of 266 px, 2 px a frame: 83 ms, and 25 ms with the surface's shadow
  taken off.
- **At the release of a card**, the main thread did work nobody looks at. Fluent lays a still copy of the face over the
  card as it leaves (`cover`), and the word fitter, which watches the whole page for new text, measured every paragraph
  of that copy, with forced layouts. In Chrome at 4x, that one callback took 9 to 17 ms, in the same task as drawing the
  next card (64 to 70 ms; a quarter of that on a phone as fast as this machine).

## Decision

1. **Every scroll area keeps its own layer** (`will-change: transform` on `.scroll`, and on the Library's list, in both
   forms it takes). A scrolled frame then moves a layer and repaints nothing behind it. Library by script, 100 px a
   frame: 70 ms to 17 ms, no frame on time to 99.4% (WebKit); Settings 83 ms to 19 ms. Chrome at 4x: 98.6% to 99.4%,
   no change beyond noise. Nothing on screen changes: the property draws nothing.
2. **The still copy of a card is marked `data-still`, and the word fitter leaves it alone** (`fit-text.ts`). Its text is
   the text the card already showed, fitted. The callback on release fell from 9 to 17 ms to nothing. Over 20 warm
   releases each way, Chrome at 4x had 13 frames longer than 33 ms instead of 16, and a worst frame of 50 ms instead of
   67; WebKit with the shadows off, which leaves the main thread alone to blame, 7 instead of 10.
3. **The frame report carries its own floor.** Its last two rows, `runner floor: a blank card with the app shadow flies
   off` and `runner floor: a plain list scrolled by script`, are measured the same way on a page with nothing of
   Fluent in it (`tests/perf/runner-floor.mjs`). A row of the app is the app's only where it is lower than its floor.

## Not chosen

- **Lightening or removing the card's shadow.** In that Safari it is the largest part of what is left (drag 96% against
  99% without it, release 55% against 86%). It would change what the mockups decide ([0003](0003-mockups-are-the-visual-authority.md)),
  and a phone's graphics chip draws a shadow in a layer for free. It waits for a trace from a real iPhone.
- **Drawing the surface's shadow somewhere that does not scroll.** Every screen shares the surface, and the same result
  came from one line.
- **Rendering the next card ahead.** It is the larger part of the release's task (20 to 28 ms at 4x), but it is the
  study screen's structure, not a cheap change, and nothing here says a phone needs it.

## What only an iPhone can confirm

None of this was measured on a phone. The layer hint is harmless where a scroll area already has its own layer, which
modern iOS may give it, and it costs one layer of memory for the screen in view. Whether the Library feels different
on an iPhone, in Safari and from the Home Screen, is for the iPhone script; the phones that share statistics already
report their own frames (`frames.scroll.slow` against `frames.scroll.total`, `frames.swipe.*`, Admin › Usage,
[0011](0011-usage-statistics.md)), so the staging build shows it from Jean's own phone after a day of use. Retire the
layer hint if iOS shows no difference and memory use matters; keep it while the frame report shows the gap.
