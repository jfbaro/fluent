# 0048 Text fits the screen instead of being cut

**Status.** Accepted. Recorded on 13 December 2026. Extended by [0060](0060-words-stay-whole.md): the study card and
Listen follow it, and no text anywhere adds hyphens. [0103](0103-library-rows-show-whole-names-and-meanings.md) ends the
Library's one-line rows: its names and meanings are whole too. [0138](0138-every-word-whole-every-choice-by-keyboard.md) counts no split word as fitting and gives text that still does not fit a line of its own (a top bar title under its actions, a segmented control as a list).

**Context.** The owner asked for a careful pass on text alignment and typography. Every learner screen was rendered
at 320, 375, 390 and 430 pt in English, Portuguese and French. Translations ran past their space: top bar titles
ended in an ellipsis ("Nouvelles cartes par…"), segmented labels wrapped or spilled ("36 500 / jours"), and
"Activé" was pushed off the Downloads screen. An expression could be split with an added hyphen ("bathwa-ter"),
icons sat 3 px above their row text, a middle dot lost its space ("Verbs ·Next review"), and the code screen split
an email address inside its domain. One role, the section heading, was drawn with three weights, and letter spacing
was hard-coded in many places.

**Decision.**

- Text that must stay on one line keeps its size while it fits and gets smaller when it does not; it is never cut.
  Top bar titles go down to 80%, then take two balanced lines, down to 65%. The labels of a segmented control share
  one size, down to 13 px. `apps/learner/src/lib/fit-text.ts` measures only when the text, the window or the fonts
  change, never during a drag.
- An expression is never split with an added hyphen. Lines break between words or after a hyphen it already has. A
  word too long for the line makes the whole title smaller, down to 65%; only past that does a word break. This
  applies to an expression's own page and the pronunciation preview; the study card follows when it is rebuilt.
- A row's value sits beside its label while both fit and moves under the label when they do not, as iOS does with
  larger text, so neither is squeezed to a word per line. A size never wraps away from its unit.
- The inner margin is 20 pt on phones narrower than 360 pt and 24 pt elsewhere.
- Each type role has one class in `apps/learner/src/styles/base.css` (section heading, screen title, lead, large
  figure, reading text with its play button). Letter spacing comes only from the `--track-*` tokens; `--track-numeral`
  and `--track-list` are added.
- Facts on one line are joined by " · ", with a space on each side; the space before the dot never breaks, so a dot
  never starts a line (`joinMeta` in `lib/typeset.ts`).
- An email address breaks after its @, never inside the domain (`components/EmailAddress.svelte`).
- French copy keeps a no-break space before : ; ? ! and » and after «, so these marks never start or end a line
  alone; a unit test checks the French strings.
- An icon beside text sits in the middle of the text: the element that holds the icon is a grid, not a line of
  text. The small play buttons sit in the middle of the paragraph they read, as in the mockups.
- Leads under screen titles are balanced; left-aligned headings keep greedy breaks, as in the mockups.

**Consequences.** Long translations stay whole at 320 pt and with 130% text. Browser tests R26 to R31 check this in
English, Portuguese and French. In French or Portuguese a title or a segmented control can be a little smaller than
in English. Fitting costs a few layout passes of one element when a screen opens. It adds about 0.5 KB gzipped to the
learner scripts.
