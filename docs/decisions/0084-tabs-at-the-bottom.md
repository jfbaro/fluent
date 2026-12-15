# 0084 Tabs at the bottom

**Status.** Accepted. Recorded on 14 December 2026. Stage 3 of [0075](0075-first-open-like-a-finished-app.md).
Amends [0050](0050-listen-on-the-phone.md) (where Listen is) and the study menu of
[0052](0052-two-grade-card-as-built.md). Amended by [0138](0138-every-word-whole-every-choice-by-keyboard.md): a longer tab name widens its own tab, with 6 px between names.

**Context.** Fluent had five places, but only Study showed a way to them: a Library button at the top left and the
rest in the ⋯ menu (Listen, Progress, Settings). Someone new did not find Listen or Progress, and every other screen
had only Back. The owner approved a bottom tab bar, as drawn, on 13 December 2026.

**Decision.**

- **Five tabs**, always in sight on their screens: Study, Listen, Library, Progress and Settings, each an icon with
  its name under it. Listen is a tab only in a release with Listen recordings, as before. The tab on show is in the
  accent colour with its icon filled in; the others are in `--ink-2`, so their small names read at 4.5:1. The bar is
  52 pt tall plus the home indicator, on the page colour, with no line above it.
- **Where they show.** On each tab's first screen and the screens under it (an expression's page, every Settings
  page). Not while signed out, on the welcome or Your way, on Add expression or in the Listen player: those are tasks
  with their own Cancel or Back.
- **History keeps Study at its foot.** Another tab opens just above Study, in place of the tab that was there, so
  Back (Android's too) always leads home in one step. The tab on show goes back to its first screen with the slide of
  a Back; tapped on that screen, it scrolls it to the top. A change of tab shows the new screen at once, with no
  slide. A tab's first screen has no Back button and no edge swipe back.
- **Study** loses its Library button. Its ⋯ menu keeps only what acts on the card: Show tips and Undo.
- **Listen** loses its row in the menu, with "Unlocks after 5 expressions you didn't remember · 2 of 5". Its tab
  is always there; before it unlocks, the tab opens the screen that explains the rule with the count ("2 of 5
  expressions", kept in one piece by R42's test), and counts `listen.locked` as a direct visit did.
- **Progress** keeps its button to Settings at the top right, as drawn.
- **Copy.** New keys `studyTab` (Study, Estudar, Estudiar, Étudier: a verb, like Listen), `sections` (the bar's
  name for screen readers) and `goToStudy` (Go to Study, on the Listen screens that cannot play, in place of Back to Study), in all
  four languages. Every name fits whole at 320 pt, Bibliothèque included.

The drawn screens are mockups 32 to 36 (`docs/design/mockups/day/`), drawn in Portuguese; renders 32 to 36 show the
same screens in Portuguese beside them.

**Consequences.**

- A learner reaches every section in one tap from any of them, and Back never wanders through old tabs.
- The tab bar takes 52 pt from the bottom of each screen that shows it; the card and every list end above it.
- Size: the bar, its icons and the router's tab moves add 1.8 KB (gzipped). With the new-card level work (0082)
  also in, a French phone loads 114.0 KB of script before the first card (budget 120 KB), and every learner script
  together is 156.6 KB, so that budget goes from 156 to 158 KB.
- Tests open sections with the tabs (`openTab` in `tests/support/fluent.ts`); `tests/browser/navigation.spec.ts`
  covers the bar.
