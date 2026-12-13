# Design

## Mockups (authority for layout and copy, decision 0003)

| Pages | Screens | Files |
| --- | --- | --- |
| 1, 2 | Email sign-in, one-time code | `mockups/day/01-email-sign-in.png`, `02-one-time-code.png` |
| 3, 5 to 7 | Question, answer, left swipe (Missed it), hide confirmation | `mockups/day/03`, `05` to `07` |
| 8 to 11 | Library, hidden expression, add expression, Progress | `mockups/day/08` to `11` |
| 12 to 15 | Settings, pronunciation, offline downloads, account and backup | `mockups/day/12` to `15` |
| 19 to 21 | Listen: its list, the wait, the meaning | `mockups/day/19-listen.png`, `20-listen-player.png`, `21-listen-meaning.png` |

Mockups 03, 05 and 06 come from ChatGPT's handoff of 13 December 2026 and show the two-grade card
([0052](../decisions/0052-two-grade-card-as-built.md)); mockup 04, the old gesture guide, is gone. The PDF
(`mockups/fluent-mobile-day.pdf`), the comparison sheets (`mockups/sheets/`) and the only Night mockup
(`mockups/night/study-night.png`) predate that change and still show the Review button and four swipes: for the
study card, the Day PNGs win, and Night takes its colours from the tokens. Values shown in mockups (email,
counts, sizes, dates) are illustrative.

The Listen mockups come from the ChatGPT handoff (12 December 2026); its player is "option 2", which shows a large
dial and two times. The app follows the handoff's refinements of it instead: the same left-aligned expression as
Study, a compact 44 pt ring beside "Meaning in 7s", the countdown as the only time on screen, no waveform
([0051](../decisions/0051-listen-plays-one-recording.md)). Renders 17 to 24 show Listen locked, ready, playing,
revealed, its list, complete and its settings, for a second learner whose misses are on the cards with test
recordings (the Worker must run with `--audio-fixtures`).

Built without a mockup, in the same language: Settings › Swipe guide ([0052](../decisions/0052-two-grade-card-as-built.md)),
the one-time note about two ratings, the usage statistics switch (0011) and the Support Fluent line and sheet (0013).

## Night

Derived from the Day screens with the token mapping in decision 0003 and `packages/shared/src/tokens.css`.

## Renders

`npm run render:screens` (local Worker running) signs in, writes a month of study history like the mockups show
(480 cards, today's plan 6 of 20, 72 reviews in 7 days, 45 of 50 scheduled recalls) and captures every screen in
Day and Night into `rendered/day/` and `rendered/night/`, with two overviews and `rendered/compare/NN-*.png`,
which puts each mockup beside its Day and Night render. Look at the comparison sheets when reviewing a visual
change. The renders use Inter; an iPhone shows the same layout in SF Pro.

## Typography

- One family: the system font on Apple devices (SF Pro, with its optical sizes), and the bundled Inter Variable
  with its optical size axis everywhere else (`packages/shared/src/fonts/`, Latin, 73 KB, SIL Open Font License).
- Sizes, tracking and weights come only from the `--fs-*` and `--track-*` tokens in `tokens.css`, measured from
  the mockups: 58 to 60 pt expressions on the card, 50 pt screen titles, 23 pt top bar titles at weight 780,
  22 pt buttons, 21 pt reading text, 20 pt rows, 17 pt secondary lines. Large text tightens (-0.036 em),
  body text stays near zero.
- Headings break greedily, as in the mockups ("Sign in to / Fluent"); paragraphs avoid a lone last word.
- Published text is shown with typographic apostrophes, quotes and ellipses (`lib/typeset.ts`, applied when
  content loads); search folds them back, so a straight apostrophe still finds a curly one.
- Numbers that change in place (counts, percentages, sizes) use tabular figures.

## Rules

- Pale page around one white surface with 28 pt corners, 8 pt outside insets and 24 pt inner margins; a faint
  shadow lifts it in Day, none in Night.
- Rows in a list are separated by hairlines, including the last row of a group.
- Large tight expression, graphite text, one indigo accent for actions, playback and selection. Colours come only
  from the tokens.
- The card turns over like a coin in 380 ms: the front folds away to edge-on, then the answer face unfolds,
  with the expression and its player in the same place and the ratings where Show meaning was
  ([0021](../decisions/0021-card-turns-over.md)). Missed it and Knew it are pale indigo buttons with an arrow
  toward their swipe; Hide card is a quiet text button under them.
- No tab bar, no permanent arrows around the card, no confetti or streaks.
- Motion uses transform and opacity only, follows the finger, and respects Reduce Motion. Pushes slide in from
  the right over 360 ms; the card flies out in 230 ms and the next one enters in 260 ms.
- Touch targets are at least 44 by 44 pt. Every screen works at 320 pt wide and with larger text.
