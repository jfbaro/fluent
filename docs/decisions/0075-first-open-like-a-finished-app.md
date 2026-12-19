# 0075 The first open feels like a finished app

**Status.** Accepted. Recorded on 13 December 2026. Amends [0024](0024-home-screen-and-reminders.md) and
[0074](0074-home-screen-steps-point-at-the-button.md) on where the Add to Home Screen offer shows.

**Context.** The owner found the first open "very amateur" and sent research on what production-quality web apps
do (install timing, the iOS top blur, the manifest, offline). A walk through `main` on an iPhone SE, an iPhone 15
and a Pixel 7 found nine problems. The worst: a new person who chose the email code in production waited for a code
that never came ([0076](0076-sign-in-says-where-the-code-comes-from.md)); there was no welcome; an iPhone user in
Safari signed in, then installed, then signed in again; the Add to Home Screen note sat under the study card and
took its room (the card's back was cut on an iPhone 15, the play button was gone on an iPhone SE, and the note
covered "Learn 10 more", R73); Progress, Settings and Listen were hidden in the ⋯ menu. The launch scripts were at
119.6 of 120 KB, so no new screen could be added. The owner approved the whole plan, with a bottom tab bar, on 13
December 2026, and then the drawn screens (welcome, sign-in, the two first choices, the guided first card, the tab
bar, the iPhone launch screen).

**Decision.** Four stages, each its own pull request.

- **Stage 0, room in the launch scripts.** The screens of someone signed out (Sign in, the code way in, the code,
  Google's return) are a script of their own, `screens/signed-out-screens.ts`, loaded only when someone is signed
  out, or ahead of time when Account opens, so Sign in still slides in at once after signing out. The release
  still carries the script. The code those screens share with the rest (strings, settings, the top bar) is named
  as one `shared` chunk in `vite.config.ts`, so a lazy screen never imports the launch script and Vite's grouping
  does not shift when a screen moves. The emphasis of the expression in its example (`lib/study/highlight.ts`) is a
  script of its own too, loaded after the first card: only the back of a card shows it, and finding the expression
  in almost every example (R77) made it 1.4 KB. The launch scripts went from 119.6 to 116.2 KB gzip. All learner
  scripts together went from 136.9 to 140.4 KB: a second script and the new sign-in screen cost about 2 KB and the
  highlighter 1.4 KB, so that budget goes from 138 to 141 KB. The launch budget stays at 120 KB, for the tab bar.
- **Stage 1, honest first steps.** Sign in says where a code comes from (0076). The Add to Home Screen offer leaves
  the study screen: the card always keeps the whole screen. After a finished session, All done makes it the first
  of its offers, before the weekly reminder and the invitation to share, at most one in a visit as before. Install
  opens Chrome's prompt on Android; Show me opens the iPhone steps (0074). Not now puts it off for two weeks, at most
  three times, and Settings keeps the row. The plan said the note could stay as one line on tall screens; in Safari
  almost every iPhone counts as short, and stage 2 takes the note away anyway, so it goes now. The iOS top blur is
  left as it is until the owner checks it on a real iPhone: Fluent uses the default status bar and a fixed page
  colour, which should already paint it.
- **Stage 2, a welcome.** One screen that says what Fluent does, with a real card. In Safari on an iPhone it
  recommends adding Fluent to the Home Screen before signing in, with Continue in Safari as the second choice, so
  nobody signs in twice or loses a session kept in Safari. Then two choices that can be skipped (meanings in English
  or your language, new cards a day), three short tips on the first card, and an iPhone launch image.
- **Stage 3, a bottom tab bar.** Study, Listen, Library, Progress and Settings, always in view. Study still opens on
  the card. The ⋯ menu keeps only what acts on the card.
- **Stage 4, polish.** Manifest screenshots and categories, `pwa-check` in CI, Android steps where the browser has
  no install prompt, Copy link inside in-app browsers, a monthly backup reminder, a first-day Progress without empty
  charts.

The drawn screens are the mockups for stages 2 and 3: `docs/design/mockups/day/01-sign-in.png` and
`26-invitation-code.png` now, the others when their stage is built. They were drawn in Portuguese on the real app.

**Cost.** Someone signed out downloads one more small script (5.3 KB gzip) before Sign in shows; on a first visit
that is one more request. An iPhone user in Safari no longer sees the Add to Home Screen offer before their first
session ends; until stage 2's welcome asks first, a session kept in Safari stays in Safari's storage. Each later
stage records its own details as it is built.
