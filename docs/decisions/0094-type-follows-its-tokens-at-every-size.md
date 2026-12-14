# 0094 Type follows its tokens at every size

**Status.** Accepted. Recorded on 14 December 2026. Builds on [0048](0048-text-fits-instead-of-being-cut.md) and
[0058](0058-text-fits-small-phones-in-every-language.md).

**Context.** The owner asked for one more check that text, and above all its fonts, looks the same everywhere,
starting with Support Fluent. Every learner screen and sheet was rendered in the four interface languages, Day and
Night, at 320 and 390 pt, and the size, weight, letter spacing and line height of every visible text was measured.
What was wrong:

- **The Pix key looked like another font.** It was set in fixed-width digits, which spread the key's hyphens apart,
  at 15 px, smaller than its own 17 px label, and it broke into one long line and one short one
  ("022ca4df-05c7-4c2f-b966-" / "a28cd1f8b24b").
- **Letter spacing ignored the size of the text.** The body set `letter-spacing` in em, and the browser hands that
  down as the body's pixels. Every text that did not set its own spacing was spaced as 20 px text: the tab names
  (11 px) nearly twice as tight as intended, the buttons under the study card, captions and notes a little too
  tight. Four places had patched it locally. The same role was spaced in two ways in one row (Progress: "Your level"
  and its value).
- **A row's label could leave a word alone.** Labels beside a value were balanced, labels beside a switch were not:
  "Mostrar o que cada gesto / fez", "Storage protected from automatic / clearing".
- **Values written outside the tokens.** Letter spacing written as raw numbers in seven places, font sizes in pixels
  on the welcome (38, 30 and 28 px), a 24 px expression name in Library spaced as a 28 px heading, the welcome's
  title spaced as a display line while every other 34 px title is spaced as a title.
- **A glyph standing in for an icon.** Listen's option buttons drew their arrow with the ⌄ character, which the
  bundled Inter does not have, so outside Apple devices it came from another font.
- **One French heading read oddly.** "Langue du sens" over the list of meaning languages.

**Decision.**

- **Spacing goes with size.** A type role sets `--tracking` to one of the `--track-*` tokens, never `letter-spacing`
  itself; one rule in `packages/shared/src/base.css` draws `letter-spacing: var(--tracking)` on every element, so the
  em is measured against that element's own size. This covers the learner and the admin. A new token,
  `--track-caps` (0.04 em), spaces a short label in capitals (US, UK). The local patches are gone.
- **The Pix key is the card's value.** It is set at the row size (20 px), weight 500, in the app's ordinary figures,
  larger than its "Pix key" label, as the address under "Signed in as" is, and its lines are balanced: it breaks only
  after a hyphen, into two lines of about the same length. The card's corners use `--radius-control`.
- **A row's label is balanced**, beside a value, a chevron or a switch. The line under a switch's label stays a
  paragraph.
- **Sizes and spacing come from the tokens.** The welcome's card uses `--fs-display-sm`, its short-screen sizes
  `--fs-heading`; Library's expression names use `--track-list`, as the token says; the welcome's title is spaced as a
  title.
- **Icons are drawn, not typed.** Listen's option buttons use the `chevron-down` icon.
- **French:** the heading over the meaning languages says "Afficher le sens en", beside "Traduire en".
- **Tests:** a browser test fails when any visible text on the main screens or the Support Fluent sheet is spaced by
  something other than a token at its own size (R96); one checks the Pix key (R97); one fails when a row's label in
  Settings leaves a short last line, in every language at 320 and 390 pt (R98).

Font weights were left as the mockups measured them: they differ by role (the top bar title 780, section headings
750, buttons 600 to 680), not by accident.

**Consequences.** Small text is a touch looser than before, as the design notes meant: tab names, the buttons under
the card, captions. The difference is a fraction of a pixel per letter, but text on the same role now matches on
every screen. Looser small text is also a little wider: in Safari at 320 pt, French "Aujourd’hui" on Progress no
longer fitted its segment at the 13 px floor, so a segmented control's labels now keep 4 px from each side of their
segment instead of 6. Writing `letter-spacing` directly still works on that one element, but its children fall back to the
body's spacing, so new styles set `--tracking`. Text with IPA or pinyin in a few catalog notes still falls back to a
system font outside Apple devices, because the bundled Inter is a Latin subset.
