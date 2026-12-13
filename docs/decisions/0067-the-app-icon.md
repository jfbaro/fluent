# 0067 The app icon: three stacked cards with a check

**Status.** Accepted. Recorded on 13 December 2026.

**Context.** Fluent's icon was two overlapping squares drawn in white lines, and the same drawing, in the accent
colour, stood beside the name on Sign in, the loading screen and the note on computers. The owner approved new
artwork, "Review. Remember. Use.": three stacked study cards, the top one white with a check, on the accent blue. It
says what Fluent does better than two squares did.

**Decision.**

- **One artwork everywhere Fluent shows its brand.** The Home Screen on iPhone and Android, the install prompt, the
  browser tab, Sign in, the loading screen, the note on computers and the admin all show the new icon. Beside the
  name it is the full icon, rounded square included, as the admin already did, so the mark is the same picture a
  learner taps on the Home Screen. The Library button keeps its two-squares symbol: that is a control, not the
  brand.
- **The artwork is kept as approved.** `icon.svg` and `icon-maskable.svg` are the owner's files, unchanged. It uses
  only the design tokens' colours (`#4858CA`, `#A5B3FC`, `#E8EBFC`, white), with no fonts, images or gradients.
- **The PNGs come from the SVGs**, rendered by `npm run icons` as before: 192 and 512 with rounded corners, a
  maskable 512 whose drawing stays well inside the safe circle Android keeps under every mask, and a square,
  opaque 180 for iPhone, which rounds it itself. The tool now also writes the admin's copies, so the two apps
  cannot drift apart. `tools/design/icons.test.mjs` checks sizes, opaque backgrounds, the safe circle, that each
  PNG matches its SVG, and that the admin's files are the learner's.
- **Releases are unchanged.** The icons, the install manifest and the page are content-addressed as before, so
  only the changed files get new addresses. The installed app keeps its identity (`id`, `start_url` and `scope`
  stay `/`), its data and its offline copy. No cache is purged and no address is reused.

**Consequences.** Phones pick up the new tab icon and the new mark on Sign in with the next release. An icon
already on a Home Screen is refreshed by the browser or the system on their own schedule: Chrome looks at the
install manifest at most once a day when the app opens, and since Chrome 144 it offers a large icon change as
"Review app update" in its menu instead of applying it silently; iPhone keeps the icon it saved until the app is
added again. Nothing in Fluent forces it, and no learner data is touched to make it happen. At 16 pixels on a screen that is not high
resolution, the check is only a hint; from 32 pixels it reads clearly. The sign-in mockups still show the old
symbol; this decision wins over them.
