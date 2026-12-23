# 0543 One way to close a sheet, and one disclosure

Accepted on 23 December 2026, with 0542 and 0544, after the first-time review. Amends
[0190](0190-sheet-and-keyboard.md), [0196](0196-install-help-arrow.md) and
[0294](0294-keep-install-steps.md).

**What was wrong.** A learner met four ways to leave a sheet: a Got it button at the foot (Today's plan, Install
Fluent), a ✕ in the corner (More actions, Listening list, Support, a usage note), a plain Cancel under a main
button (every question), and, inside the install sheet, a triangle from the browser to open the extra help, which
looked like nothing else in the app.

**Decision.**

- Two kinds of sheet. A sheet that informs or lists (Today's plan, Install Fluent, More actions, Listening list,
  Support, usage notes) closes with the ✕ in its corner, the Close button of 0190, and has no button at the foot. A
  sheet that asks (the ConfirmSheet, and Edit profile picture) keeps its main answer, an optional second one, and a
  plain Cancel last.
- Everything else about closing stays: the handle drags down, Escape and Back close, a tap on the dim area closes.
- The words "Got it" are gone from the app, in all four languages (`gotIt`).
- One disclosure for `<details>`: the label in the accent colour and a chevron that turns down when it opens. Install
  Fluent's "Can't find the button?" and Swipe guide's "Keyboard" use it, from one rule in `base.css`.
- The last button of a sheet keeps at least 30 pt under it (more with a home indicator), so it stays a full touch target
  clear of the tab bar's band: a checker that does not know a sheet lies over the bar saw Cancel half under it at 760 pt.
- The install sheet keeps its height rule and its arrow at the foot, pointing at Safari's own button (0196). With no
  Got it, the arrow is the last thing in the sheet. 0294 keeps the steps in place as before.

**Why the ✕ and not Done.** The Close button was already in four sheets, it sits where the thumb is not covering the
text, and a sheet with a Done button in its corner and one with a ✕ would be two ways again. Apple's own sheets use
either one; the point is that Fluent uses one.

**Tests.** Journeys that tapped Got it tap Close. The install-sheet layout journey (R221) now checks that the arrow and
the Close button are in view in every language and Safari version.

**Amended on 23 December 2026 by [0591](0591-one-empty-state-one-button-height-one-gap.md).** Admin uses the same
chevron on every section that opens and closes, so the browser's triangle is gone from it too.
