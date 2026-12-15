# 0078 The admin lines up on one edge and says failures in words

**Status.** Accepted. Recorded on 13 December 2026. Amends [0062](0062-the-admin-looks-like-fluent.md). Amended by
[0133](0133-the-admin-asks-before-what-it-cannot-take-back.md): a request with no answer is never called offline.

**Context.** After generation 8 the owner opened the admin again and called it poor and misaligned. Staging showed
the sign-in screen with `NOT_FOUND` in a loose box under the panel: Google sign-in was not set up there yet, the
Worker answered 404 with only its code, and the admin printed the code. On a phone the brand, the menu, the page
title and the panels each started at a different distance from the edge (8, 20, 22 and 32 px), and the menu was cut
on both sides with a fade on the right only. On a computer the speed table ran off its panel with five line
headings, fact rows put the label and the value about 1,000 px apart, and raw codes were on screen: `BR`, release
names such as `8·09fbd17a`, and "– for 9 in 10" when there was no figure. People was a wall of grey buttons, the
catalog drew 200 cards at once and cut every meaning, and dates and language names broke in the middle.

**Decision.**

- **One edge.** A page has one gutter, `--gutter` in `admin.css`: 16 px on a phone, 12 px under 360 px and 24 px
  from 768 px. The brand, the first tab, the page title and the panels start on it. On a computer the brand and the
  sections start on one line in the sidebar. A browser test checks both.
- **The phone menu is text tabs.** The current section is underlined in the accent colour and scrolled to the
  middle of the row, never by scrolling the page. A fade shows only on a side that has more tabs
  (`lib/scroll-edges.ts`, shared with wide tables).
- **Failures are sentences.** `errorMessage()` in `lib/errors.ts` turns a status and a code into a plain sentence
  and keeps the server's own sentence when it sends one. A bare code such as `NOT_FOUND` or `HTTP 502` never reaches
  the screen. A failure shows inside the panel it belongs to. When the server has no Google sign-in, the sign-in
  screen says so and how to set it up, and hides the button that cannot work.
- **Tables fit their panel.** The speed table has one row per measure and one column per platform, with the median
  and, below it, the time 9 in 10 stay under. Wide tables fade at the edge that has more, and the sign-in activity
  table opens at the newest day. A heading that cannot fit wraps on whole words.
- **Facts sit in two columns** once a panel is wide enough (44rem), so a label is never far from its value.
- **Words, not codes.** Countries are named (`Intl.DisplayNames`), a release is "Generation 8", a missing figure is
  left out instead of shown as a dash. Dates, times, languages and swipe layouts keep their words together with
  no-break spaces. An email address breaks only after its @, and each side moves whole to the next line, hyphens
  and all (`EmailAddress`, shared with the learner).
- **Quiet buttons for row actions.** Block, Unblock and similar actions in a list are text buttons in the accent
  colour (red for a block), so a row reads as data first. The only solid button on a page is its main action.
- **The catalog shows 50 cards at a time**, with "Show 50 more", and meanings are never cut.
- **Quiet events fold away.** The sign-in events that had none in the period are one line that opens to the list.

**Cost.** The gutter and the 44rem and 56rem breakpoints are numbers to keep in step with the learner's tokens if
those change. Folding the quiet events adds one tap to see them.
