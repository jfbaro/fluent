# 0119 Add to Home Screen, hardened: Safari 27, a prompt that fails or is closed, and what was checked

**Status.** Accepted. Recorded on 15 December 2026. Amends [0024](0024-home-screen-and-reminders.md),
[0074](0074-home-screen-steps-point-at-the-button.md), [0075](0075-first-open-like-a-finished-app.md) and
[0088](0088-home-screen-steps-on-android-and-copy-link.md).

**Context.** The owner asked for an audit of the install flow with its architecture and look kept: what the newest
browsers offer, what is wrong, a better count of the funnel, regression tests, and a clear list of what needs a real
phone. The audit found six faults, one wrong sentence and one gap.

1. **Safari 27 moved Share.** iOS 27 (14 September 2026) puts Share in the Page Menu, the button at the left end of
   the address bar, in the default Compact layout. Apple's own steps for iOS 27 read: tap the Page Menu, then Share,
   scroll to Add to Home Screen, turn on Open as Web App, tap Add. Fluent said "Tap ⋯ below" and its arrow pointed at
   the bottom right, which is another button now. Safari 27 still reports iOS 18 (`iPhone OS 18_7`), so only its own
   `Version/27` shows it.
2. **A prompt Chrome refuses broke Install.** The prompt opens once and only during a tap. Fluent did not catch the
   refusal, so it showed an unhandled error, kept the Install button, and the button did nothing from then on.
3. **Closing Chrome's prompt was forgotten.** Chrome offers a new prompt event at once after a close, so All done
   asked again on the next visit, and the new event could be overwritten by the answer to the old one.
4. **A computer was offered the Home Screen.** Chrome's prompt on a computer made All done and Settings say "Get
   Fluent on your Home Screen". Fluent is made for phones, and Chrome shows its own install button there.
5. **An installed Android phone kept offering it.** In a browser tab after installing, Chrome fires no prompt, so
   Fluent fell back to the browser's menu steps and Settings showed them for an app that was already there.
6. **The arrow was drawn on every width.** The iPhone Duo (iOS 27.1, October 2026) has no Compact bar: its outer
   screen is about 466 pt wide, its inner one about 626 pt and laid out like an iPad. A phone on its side does the
   same. The arrow then pointed at nothing.
7. **A wrong sentence.** The steps told an Android learner to "sign in" after opening the app. An Android app shares
   the browser's storage and opens signed in; only an iPhone's Home Screen app starts empty.
8. **Gap: no count before an account.** Every `install.*` count made before sign-in was dropped, so the welcome's
   Add to Home Screen, Copy link, and an install during onboarding were never seen. The Home Screen app of an iPhone
   starts with no account, so its first open, the only sign of an install there, was seen only by those who went on
   to sign in again (R132).

**Decision.**

- **Safari 27 has its own steps.** `homeScreenPath()` returns `page-menu` for `Version/27` and later: the Page Menu,
  Share, Add to Home Screen. The arrow points at the Page Menu, about 116 pt from the left edge (measured on Apple's
  iOS 27 picture, to be checked on a real iPhone). Safari 26 and earlier Safari are unchanged. `safariTab()` names the
  three Safari paths, so the welcome's "Continue in Safari" follows them.
- **No step for Open as Web App.** It is on by default: WebKit says "By default, every website added to the Home
  Screen opens as a web app", and a learner who switches it off gets a bookmark that opens the browser. Apple's
  steps list it, but each step costs 52 pt of a sheet that already scrolls on a short screen, so it stays out.
- **The arrow shows only on a phone held upright**, up to 449 pt wide. Anywhere wider, the Duo or a phone on its
  side, the steps stand without it.
- **A refused prompt shows the browser's own steps.** Fluent counts `install.failed`, opens the Android menu steps
  at once, and the next tap shows them again (the prompt is spent). Nothing is awaited before `prompt()`, which Chrome
  opens only during the tap.
- **Closing the prompt is a Not now.** It counts `install.dismissed`, waits two weeks (three times at most, as in
  0075), and Settings keeps an Install row that opens the fresh prompt Chrome offers.
- **Nothing on a computer.** Fluent does not take Chrome's prompt there; the browser's own button stays.
- **Installed is remembered.** `appinstalled`, or a run in the app's display mode, sets `installed` in
  `fluent.prompts`. A browser tab on Android then offers nothing, until Chrome fires its prompt again, which it does
  only while Fluent is not installed. A browser tab on an iPhone cannot know, because the Home Screen app keeps its
  own storage.
- **One quiet line for views of Safari or Chrome inside other apps.** A page shown in an app's own view of Safari or
  Chrome (Safari View Controller, Chrome Custom Tabs) carries no mark in the user agent and cannot add a page to the
  Home Screen. The steps end with "Opened from another app? Open this page in Safari first." (or "in your browser").
  The line is hidden on screens under 640 pt tall, so the steps and the button stay in reach. Apps that name
  themselves keep their own steps and Copy link (0088).
- **Counters.** `install.dismissed`, `install.failed` and `install.opened` are new, each listed in `COUNTER_NOTES`.
  `install.opened` counts the first open from the Home Screen with that storage, once: on an iPhone it is the only
  sign that an install happened, since Safari fires no `appinstalled`. `install.done` also counts an install made
  from the browser's menu, once.
- **Counting before an account (R132).** Any count whose name starts with `install.` and is made while no account is
  open waits in the phone's localStorage with the faults of 0116, for at most 7 days, and is added to the account's
  days once one is open. Nothing else is kept this way, and nothing leaves the phone before an account decides: the
  sharing switch holds as it does for every other day. The first open from the Home Screen is counted when the first
  screen shows, whether that is Sign in or a card, so a learner who opens the app and goes no further is seen.
- **Android's last line.** "Then open Fluent from your Home Screen." with no "and sign in".

**Not adopted, checked on 14 and 15 December 2026.**

- **Web Install API.** `navigator.install()` and `<install>` are on by default in Chrome and Edge 158 and later on
  Windows, macOS, Linux and ChromeOS ([report](https://helpdeskgeek.com/edge-chrome-web-install-api-install-web-apps/)).
  Nothing says Android has it, and Safari has no such API. Chrome's own guide calls it "a volatile feature that is
  shipped in only a single browser engine and may still change" and keeps `beforeinstallprompt` as the fallback
  ([Installing web applications](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app)).
  A branch for it could not run on any phone Fluent offers installing to, nobody could test it, and it would spend
  bytes of a learner script that is near its budget. Revisit when Chrome ships it on Android: one call in `add()`,
  behind `'install' in navigator`, made straight from the tap.
- **`getInstalledRelatedApps()`.** Chromium only, and it needs the manifest's address in `related_applications`.
  Fluent's manifest address changes with every release (0091), and an empty answer means "unknown", not "absent".
- **Adding to the Home Screen from a page.** No browser offers it to a page except the desktop Chrome call above.
  Apple's `SFAddToHomeScreenActivityItem` is for browser apps only
  ([documentation](https://developer.apple.com/documentation/safariservices/sfaddtohomescreenactivityitem)), so on an
  iPhone the steps stay.
- **`@khmyznikov/pwa-install`.** Still not used, for the reasons in 0074.

**Needs a real phone.** None of this could be tried on a device from the cloud workspace.

- iPhone, Safari 27: the Page Menu where the arrow points on a small (SE) and a large (Pro Max) screen; Share under
  it; the Open as Web App toggle shows on when Fluent is added and Fluent opens as an app; Bottom and Top layouts,
  where Share stands alone.
- iPhone, Safari 26: ⋯, Share and View More, as written.
- iPhone Duo, closed and open, and a phone on its side: the steps without an arrow, and Safari's own buttons.
- Safari View Controller (the link opened from Mail, Messages, Notes, Slack) and Instagram, Facebook, LinkedIn on iPhone
  and Android: the steps and Copy link.
- Android Chrome: Install, then dismiss, and the new prompt from Settings; a refused prompt; the same after
  uninstalling; Chrome Custom Tabs (a link from Gmail). Samsung Internet and Firefox: the menu steps and their words.
- After installing on Android, the app opens already signed in, and a browser tab shows no offer; after removing
  the app, it does again.
- First open of the Home Screen app on an iPhone is counted once in Admin › Usage.

**Cost.** One more line in the steps (the quiet line about other apps, hidden on short screens), 0.5 KB gzipped on the
scripts the first card waits for (121.84 KB on main, 122.37 KB here), and one more place to revalidate with each iOS
release ([platform register](../quality/platform-optimisations.md)). That is over the budgets of 122 KB for those
scripts and 170 KB for all learner scripts (170.20 KB here), so they go to 122.5 and 170.5 KB. The new lines of copy in
the four languages, the Safari 27 path and the failure and dismissal handling are what the half kilobyte buys; no
dependency is added. `layout.spec.ts` checks the sheet at 393 x 659, what is left of an iPhone 15 Pro under Safari's
bars: in four languages and for Safari 27, 26 and earlier it shows whole, with Got it and the arrow in sight. At 375 x
553, an SE under Safari's bars, the Safari 27 sheet is 5 pt taller than the screen and scrolls; shortening its first
step to one line would gain 8 pt. A learner who chose Safari's Bottom or Top layout still sees an arrow at the corner
while Share stands elsewhere, as before. A stale `installed` flag can hide Settings' row on Android if Chrome stays
silent after the app is removed.
