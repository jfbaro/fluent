# 0091 Install screenshots, a category and pwa-check in CI

**Status.** Accepted. Recorded on 14 December 2026. Part of the finishing touches of
[0075](0075-first-open-like-a-finished-app.md); the owner's research (pwa-research.zip, items MAN-01 and section 10).

**Context.** Chrome on Android shows a larger install sheet, with pictures of the app, when the install manifest
lists narrow screenshots; without them it shows a small one-line prompt. Nothing checked the install manifest, its
icons or the launch images from outside, as a browser reads them.

**Decision.**

- **Four screenshots** in the install manifest: the card's front, its back, Listen and Progress, from the Day renders
  of the real app in English (the manifest's language), 780 x 1688 px (a 390 x 844 pt screen at twice its size),
  `form_factor: narrow`, each with a label. `npm run render:screens` writes them into
  `apps/learner/src/assets/install/` from its renders (the list is `tools/design/install-screenshots.mjs`), so they
  follow the app's look. The release publishes them as objects phones never download, like the launch images (0087);
  copying a release to production (0081) now also copies what the install manifest names.
- **`categories: ["education"]`** in the install manifest.
- **pwa-check**, `@pwa-today/pwa-check` 0.1.11 pinned, runs in the Quality workflow against the local Worker
  (`npm run check:pwa`). Any failure fails, and so does any warning not on the list in `tools/quality/pwa-check.mjs`,
  where each one left alone has its reason: icon sizes and masks Android does not use, shortcuts, share and file
  handling Fluent does not do, no wide (computer) screenshot, portrait only, `clients.claim()` by design (0055).
- **Budget.** 0088 to 0090 add 2.0 KB (gzipped) of script: every learner script together is 158.7 KB, so that budget
  goes from 158 to 160 KB, and a phone loads 115.5 KB before the first card (was 114.0; budget 120 KB).

**Consequences.**

- Android's install sheet shows Fluent's screens, in English for every learner (one manifest serves all languages).
- R2 keeps about 180 KB of screenshots, stored once while they do not change.
- A new pwa-check version is a deliberate change: its new warnings fail until each is fixed or listed with a reason.
