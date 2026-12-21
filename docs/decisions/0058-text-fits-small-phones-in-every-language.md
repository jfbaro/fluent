# 0058 Listen's words and wide buttons fit small phones in every language

**Status.** Accepted. Recorded on 13 December 2026. Builds on [0048](0048-text-fits-instead-of-being-cut.md).

**Context.** After the typography pass (0048) the owner asked for one more look at how text lines up. The study
card and Listen were rendered in all four interface languages at 320, 375, 390 and 430 pt wide, in the heights an
installed app and Safari leave, and every other screen in all four languages at 320 and 375 pt; 0048 had checked
English, Portuguese and French. What was still wrong:

- The player's two option buttons took two or three lines in Portuguese and Spanish, even on a 390 pt iPhone.
- On a short screen, Listen's choices and the player's example were cut at the bottom with nothing to show that the
  screen went on. Where the cut fell between two blocks, a fade would have had nothing to fade. The player also
  squeezed its answer, so the example ran past the end of the scroll and could not be brought clear of the edge.
- "Next card in 1 / min" could end a line with the number, and "2 de / 5" could split across two lines.
- Speeds read "0.75×" in languages that write sizes as "0,1 MB".
- Wide buttons such as "Télécharger la bibliothèque" took two cramped lines that touched their edges at 320 pt, and
  at 375 pt in French, and their icons shrank.

**Decision.**

- The player's option buttons say "10 s to think" and "Speed 1×", the wording of the player mockup (20), which decides
  over the handoff's notes. They share one size and keep one line: they get smaller together, down to 85%, and below
  that show only their values, "10 s" and "1×". Each keeps its full words as its accessible name.
- A scrolling area tells its screen when its content runs past its bottom edge (`lib/overflow.ts`). The last
  visible line then fades out (the `fade-end` role of 0048), and a foot of buttons under the area shows its top
  edge, as an iPhone toolbar does when a list runs under it. The edge shows even when the cut falls between two
  blocks. Empty space never fades: when only the area's bottom padding is cut, nothing is hidden. Listen and a
  hidden expression's page (above Restore to study) measure this way. The study card keeps its own measure of its
  reading area for now, because the card is being rebuilt at the same time; it should move to `lib/overflow.ts`
  then. The player's blocks are never squeezed, so the last line can always be scrolled clear of the fade.
- A number never ends a line apart from its unit in running text ("1 min", "10 s", "3 days"), and "2 of 5" stays in
  one piece: `strings.ts` writes a no-break space there, and a unit test checks all four languages. A segmented
  control's label may still stack a number over its unit as its last resort ("36 500" over "jours"), because it is one
  control, not a sentence.
- Speeds use the language's decimal mark, as sizes do: 0,75× in Portuguese, Spanish and French.
- The words of a wide button that can run long (`components/ButtonLabel.svelte`) keep one line and get smaller
  down to 80%, as a top bar title does; only below that do they take two balanced lines. Every wide button keeps
  20 pt clear of its sides, and its icon keeps its size.
- The layout tests run in Spanish too.

**Consequences.** From 375 pt up, every wide button keeps one line in all four languages. At 320 pt four labels take
two lines (restore from a file in Spanish and French, download the library in French, Continue with Google in
Portuguese). In Portuguese and Spanish the player's option buttons are a little smaller at 375 pt and show only
their values at 320 pt. A Listen screen that scrolls shows a thin line above its buttons. Regression tests R41 to
R47 check all of this. Listen's French player was not rendered, since French recordings arrive in January
([0046](0046-recorded-voice.md)).

Amended on 21 December 2026. Measure the first visible content at once.
When a translation changes the list of children, refresh the observed
elements together at the next frame. Reconnecting them in the middle of
a resize can make WebKit drop a notification above Restore (R473).
