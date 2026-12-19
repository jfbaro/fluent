# 0103 Library rows show the whole expression and the whole meaning

**Status.** Accepted. Recorded on 14 December 2026. Ends the Library exception of
[0048](0048-text-fits-instead-of-being-cut.md), where each row kept one line for the expression and one for its
meaning, cut with an ellipsis.

**Context.** The Library cut long names and meanings with "…" ("4PL (fourth-party logistic…", "A provider that
manages and integr…"). The owner's rule is that text is never cut (0048, 0060), and on 14 December 2026 the owner
confirmed it for the Library too: wrap, and only in an extreme case make the text a little smaller to fit. The
catalog's meanings run from a few words to 198 characters (half are under 88), so a meaning takes one to seven
lines between 320 and 430 pt.

**Decision.**

- **Whole names and meanings.** Each row shows its expression and its meaning in full, wrapping between words as
  everywhere (0060). A word too wide for its line, which a personal expression can have, makes that line smaller
  first, down to 75%, with the fitText action the titles use; only past that does the word break.
- **A row is as tall as its text.** A row with one line of each is the 92 pt row of the mockup; longer ones grow.
- **The list still draws only the rows near the screen.** Each drawn row reports its height (a ResizeObserver), and
  the list places every row under the ones above it (`lib/library/row-heights.ts`). A row not drawn yet counts as 140 pt.
  Heights are kept for the visit and the width, so Back from an expression finds every row where it was. When a row
  above the view turns out taller or shorter than its estimate (after a jump far down), the scroll position moves by
  as much, so the rows in view stay still. The list turns off the browser's own scroll anchoring for this.

**Not chosen.** Drawing all 3,232 rows and letting `content-visibility` skip the hidden ones: every visit to Library
would build them all, and Safari, which has no scroll anchoring, would move the rows in view when one above was laid
out. Two lines with a fade: still a cut.

**Consequences.** The Library shows about four rows on an iPhone instead of six, and a long meaning makes the list
longer. Moving through the list does a little more: each row newly drawn is measured once. Measured in headless
Chromium with the CPU slowed 4 times (390 pt, 90 wheel steps through the list, 5 runs each): 0 to 1% of frames late on
this change against 4 to 10% before, since fewer, taller rows are drawn; script time while scrolling went from about
0.33 to 0.57 s and layout time from 0.27 to 0.22 s. Not measured on a real phone. Together with 0102 and 0104 the
learner's launch scripts grow by 0.7 KB gzipped (116 of 120 KB) and the styles by 0.07 KB; the styles were at 10.99 of
their 11 KB budget, which goes to 11.5 KB. Browser test R105 checks
at 320 pt that no name or meaning is cut, that rows sit one under the other, far down the list too, and that Back
finds the same place.
