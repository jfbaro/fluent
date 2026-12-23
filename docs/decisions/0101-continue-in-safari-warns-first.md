# 0101 Continue in Safari warns first

**Status.** Superseded by [0539](0539-the-welcome-recommends-once.md). Recorded on 14 December 2026. Amends the welcome of
[0079](0079-a-welcome-your-way-and-a-guided-first-card.md).

**Context.** In a browser tab on an iPhone the welcome recommends Add to Home Screen, with Continue in Safari
(Continue in the browser in other browsers) under it as a text button in the accent colour. The owner asked for that
way on to stand out a little less, and for anyone who still takes it to be told, clearly, that the experience may not
be the best. Two things really are worse in an iPhone browser tab: Fluent can't send study reminders there (iOS sends
web notifications only to an app on the Home Screen), and what is studied in the tab stays in the browser's storage,
which the app on the Home Screen does not share.

**Decision.**

- **A step quieter.** Continue in Safari keeps its place under Add to Home Screen and the note, in sight on every
  phone (R83), with the same 44 pt tap target. It takes the secondary ink (`--ink-2`) instead of the accent colour,
  and the callout size (18 px) instead of 21 px.
- **A warning before going on.** A tap opens a sheet: "Better on your Home Screen", then two short
  sentences that say only what is true: "In Safari, Fluent can't remind you to study. And what you study here stays
  in Safari: the app on your Home Screen starts without that progress." (In the browser, in this browser, in other
  browsers.)
- **Two ways out, the recommended one first.** Add to Home Screen opens the steps of
  [0074](0074-home-screen-steps-point-at-the-button.md) once the warning has slid away; Continue in Safari anyway
  (Continue in the browser anyway) goes to Sign in. Escape, Back or a tap outside closes the warning and keeps the
  welcome. The warning shows each time the way on is taken; it is one tap, and nothing is saved.
- **Copy in the four languages**, written naturally: "tela de início", "pantalla de inicio", "écran d'accueil".

**Consequences.** Someone who goes on in the browser has read, once, what they give up, and can still add Fluent
with one tap from the warning. The welcome itself looks the same apart from the quieter button. Tests that sign in
from the welcome in Safari take one more tap (`toSignIn` in `tests/support/fluent.ts`); the warning has its own
journey in `first-open.spec.ts`, its accessibility check in the first-open test, and a 320 pt check in every
language in `layout.spec.ts`.
