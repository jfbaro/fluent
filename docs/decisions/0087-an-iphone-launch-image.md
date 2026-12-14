# 0087 An iPhone launch image

**Status.** Accepted. Recorded on 14 December 2026. Part of the finishing touches of
[0075](0075-first-open-like-a-finished-app.md).

**Context.** Opened from the Home Screen, an iPhone shows a blank white screen until the page draws, then Fluent's
splash fades in: in Night that is a white flash before a dark app. Android draws its own launch screen from the
install manifest (icon, name and background colour), but iOS shows a picture only when the page links one with
`apple-touch-startup-image`, and only when the link's media query names that phone's exact screen. The owner
approved the drawn launch screen (the icon alone in the middle of the page colour) on 13 December 2026.

**Decision.**

- **One picture per iPhone screen and look.** The 13 portrait screen sizes Apple lists from the iPhone SE (1st
  generation) to the iPhone 17 Pro Max, in Day and Night: 26 PNGs, each the app icon 112 pt wide in the middle of
  the page colour (`#eef0f5` in Day, `#0b0b10` in Night, as in the tokens). Each link's media query names the width,
  height, pixel ratio, portrait and `prefers-color-scheme`, so the phone picks its own size in its own look. The list
  lives in `tools/design/launch-screens.mjs`; `npm run icons` draws the pictures from the icon artwork into
  `apps/learner/src/assets/launch/`, where they are committed.
- **Read by iOS, never by the app.** The release adds them as objects phones do not download, like the link preview
  image (0047): they are not in the inventory, the service worker never fetches them, and only iOS reads the one it
  needs when Fluent is added to the Home Screen.
- **The same icon stays put.** Opened from the Home Screen, the app's splash shows the same icon, the same size, in
  the same place, with no fade, until the first screen is ready; the picture hands over to the app without a jump.
  In a browser tab the splash stays as it was (the Fluent name, fading in after a moment).
- **No new copy.** The pictures have no words, so there is nothing to translate.

Mockup 37 (`docs/design/mockups/day/37-launch.png`) is the drawn screen; render 37 is the 390 x 844 pt picture in
Day and Night.

**Consequences.**

- Opening from the Home Screen no longer flashes white, and the icon on screen does not move between iOS's picture
  and the app.
- The learner HTML grows by 26 `link` tags, from 1.1 to 1.9 KB gzipped; the app downloads nothing more. R2 keeps
  288 KB of pictures, stored once and kept by every release that does not change them (same digests).
- iOS takes the picture when Fluent is added to the Home Screen and may keep it; someone who added Fluent before
  this release may need to add it again to see it.
- iOS follows the phone's look, not Fluent's Appearance setting: someone who chose Night in Fluent on a phone in
  light mode sees the Day picture for that moment.
- A new iPhone screen size shows a blank screen at launch, as before, until its size is added to the list.
- Not yet checked on a real iPhone; the browser tests check the links, the sizes, the icon's place and that the
  app never fetches a picture.
