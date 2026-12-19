# 0074 The Home Screen steps point at the browser's own button

**Status.** Accepted. Recorded on 13 December 2026. Amends [0024](0024-home-screen-and-reminders.md). Safari 27's Page
Menu, the Open as Web App step and the arrow on phones only are in [0119](0119-harden-add-to-home-screen.md).

**Context.** The owner asked for a one-tap way to add Fluent to the Home Screen. Android already has it: Install
opens Chrome's own prompt (`beforeinstallprompt`). iPhone cannot have it. Safari has no install prompt and no
install API: `beforeinstallprompt` and `navigator.install()` do not exist there, and Apple lets no page add itself.
Chrome 158 shipped `navigator.install()` and the `<install>` element in November 2026, on computers only. The old
iPhone sheet had three steps and a paragraph, and it said Share without saying where. Safari 26 moved Share under
⋯ in its default Compact layout, and its share sheet now shows a short list first, with the rest under View More.

**Decision.**

- **The iPhone steps say where to tap and point there.** Safari 26 or later: ⋯ below, Share, then View More and Add
  to Home Screen. Earlier Safari: Share below, then Add to Home Screen. Each step shows the symbol the learner will
  see. An arrow at the bottom of the sheet bobs toward the first button, which sits right under the page: ⋯ at the
  bottom right, or Share in the middle. That button's symbol is filled in the accent colour, like the arrow.
- **Other iPhone browsers get no arrow.** Chrome, Firefox, Edge and others keep Share in different places, so the
  steps say "Tap Share in your browser". An iPad gets the same.
- **A page opened inside an app goes to Safari first.** Instagram, Facebook and similar apps open links in their own
  view, which cannot add a page to the Home Screen. The steps there are: open this page in Safari, then Share and Add
  to Home Screen.
- **Shorter.** Two or three short steps and one line: open Fluent from the Home Screen and sign in. The paragraph
  on separate progress is gone; 0024 keeps the reason.
- **How the browser is told apart.** Safari 26 reports iOS 18.6 whatever the system is, so `homeScreenPath()` in
  `lib/platform/platform.ts` reads Safari's own `Version/`. A browser that names itself (`CriOS`, `FxiOS`, `EdgiOS` and
  others) is another browser; a string without `Safari/`, or naming an app, is an app's own view. A page cannot read
  which tabs layout the learner chose; Compact is the default, and in Bottom or Top the Share button shows itself.
- **One sheet.** The study note, Settings and Reminders open the same sheet, kept in `App.svelte` and opened through
  `homeScreen.add()` and `homeScreen.showGuide()`. Changing screens closes it.
- **Android is unchanged.** Install opens Chrome's prompt in one tap. `navigator.install()` is not used: Fluent is
  for phones, and Chrome 158 offers it on computers only.
- **Not the pwa-install component.** The owner suggested `@khmyznikov/pwa-install` 0.7.0 (MIT, September 2026). It
  is good, but it is built on Lit, a second UI framework (commandment 17), and adds about 38 KB gzip plus Lit and an
  in-app detector to a learner script already at 118 of 136 KB. Its sheet draws its own styles and words inside a
  shadow root, outside the tokens, the mockups and `strings.ts`. Its Android path is the same `beforeinstallprompt`
  call, and its Web Install API path only helps computers. Two of its ideas are taken instead: the View More step in
  Safari 26 and sending in-app views to Safari.

**Cost.** The place of Safari's buttons can change with any iOS release. It is recorded in the
[platform register](../quality/platform-optimisations.md), to check on a real iPhone before each release. A learner
who chose Safari's Bottom or Top layout sees the arrow at the right corner while Share sits in the middle. In-app
views are known only by name, so a new app can be missed; it then gets the steps for another browser.
