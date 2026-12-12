# Design

## Source mockups (authority for layout and copy, decision 0003)

| Pages | Screens | Files |
| --- | --- | --- |
| 1, 2 | Email sign-in, one-time code | `mockups/day/01-email-sign-in.png`, `02-one-time-code.png` |
| 3 to 7 | Question, swipe guide, answer, left swipe, hide confirmation | `mockups/day/03` to `07` |
| 8 to 11 | Library, hidden expression, add expression, Progress | `mockups/day/08` to `11` |
| 12 to 15 | Settings, pronunciation, offline downloads, account and backup | `mockups/day/12` to `15` |

All 15 in one file: `mockups/fluent-mobile-day.pdf`. Comparison sheets: `mockups/sheets/`. The only Night
mockup: `mockups/night/study-night.png` (question, answer, left swipe). Values shown in mockups (email, counts,
sizes, dates) are illustrative.

## Night

Derived from the Day screens with the token mapping in decision 0003 and `packages/shared/src/tokens.css`.
The built app's Night screens, rendered by `npm run test:journey`, are in `rendered/night/` with an overview
in `rendered/night-overview.png`. The Day equivalents are in `rendered/day/` and `rendered/day-overview.png`.
Compare `mockups/day/NN-*.png` with `rendered/day/NN-*.png` when reviewing changes.

## Details to keep

- Pale page around one white surface with 22 to 26 pt corners, 12 pt outside insets, 22 pt inner margins.
- Large tight expression, graphite text, one indigo accent for actions, playback and selection.
- The expression and its player stay in place when the meaning appears; Show meaning is replaced by
  Translate and Review in the same anchored area.
- No tab bar, no arrow compass around the card, no confetti or streaks.
- Motion uses transform and opacity only, follows the finger, and respects Reduce Motion.

`mockup-generation-notes.md` keeps the prompts that produced the mockups.
