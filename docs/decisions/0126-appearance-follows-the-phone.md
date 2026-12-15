# 0126 Appearance follows the phone, and says so

**Status.** Accepted. Recorded on 15 December 2026. Builds on [0003](0003-mockups-are-the-visual-authority.md) (Night
derived from the Day mockups) and [0087](0087-an-iphone-launch-image.md) (the launch picture follows the phone).

**Context.** The owner saw Fluent in Night in Chrome on an iPhone, and in Day in Safari and from the Home Screen, and
suspected the clock. Appearance has three choices, Automatic (the default), Day and Night. Automatic never reads the
clock: it follows `prefers-color-scheme`, which iOS sets from the phone's own Light or Dark setting (itself switched
by the owner's schedule, if any). The screenshots show Safari's own menus in light, so the phone was in light mode
at 13:17. What differs between Chrome, Safari and the installed app is where the choice is kept: each has its own
storage on iOS, so a Night picked in one is not seen in the others. The code did have one real gap: the page had a
single `theme-color` tag, set once at start, so the browser bar and status area kept the Day colour on a dark phone
until a reload, and an explicit Day or Night could not be told apart from Automatic by the bar.

**Decision.**

- **Automatic keeps following the phone.** No clock, no new setting, and Automatic stays the default.
- **The bar has one colour per look.** `index.html` has two `theme-color` tags, `#eef0f5` for light and `#0b0b10`
  for dark, each with its own media query, so the browser picks the one that matches the phone at any moment, with
  no script. Day or Night chosen in Settings sets both tags to that look, so the choice wins over the phone.
- **The Appearance screen says what Automatic does.** One line under the list: Automatic follows the phone's appearance,
  and Day and Night apply in this browser or app only. It is in English, Portuguese, Spanish
  and French.

**Consequences.**

- A phone that switches to dark while Fluent is open gets a dark bar at once.
- Someone who sees different looks in two browsers is told why, on the screen where they would look for it.
- The choice is still kept per browser or app, not in the account. Moving it to the account would be a new
  decision.
- The learner scripts budget is nearly spent (182.99 of 183 KB gzipped), so the line is kept short. The next
  addition to the learner needs room made or the budget raised by its own decision.
- Regression R136.
