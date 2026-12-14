# 0088 Home Screen steps on Android, and Copy link inside other apps

**Status.** Accepted. Recorded on 14 December 2026. Part of the finishing touches of
[0075](0075-first-open-like-a-finished-app.md). Amends [0074](0074-home-screen-steps-point-at-the-button.md).

**Context.** On Android, Fluent offered Add to Home Screen only where Chrome fired its install prompt. Firefox never
does, Samsung Internet does only sometimes, and Chrome holds it back for a while after someone dismisses it: those
learners saw no way to install at all. And a page opened inside Instagram, Facebook and the like cannot be added to
the Home Screen; the steps already said to open it in Safari first, but some of those apps hide that choice.

**Decision.**

- **An Android browser without the prompt** gets the Settings row Add to Home Screen, which opens the steps in its
  own menu: "Tap the browser's menu, ⋮ or ☰", then "Tap Add to Home screen or Install app" (Chrome's, Firefox's and
  Samsung Internet's own words, in each language). No arrow: the menu's place differs between browsers. All done
  makes no offer for it, because Chrome may still fire its one-tap prompt later and because a learner who already
  installed Fluent from Chrome's menu cannot be told apart. Once a learner dismisses Chrome's prompt, the Settings
  row stays, with these steps.
- **A page inside an app on Android** (a WebView, or an app that names itself) gets three steps: open the page in
  the browser from the app's menu, then the two above.
- **Copy link** sits under the steps of a page inside an app, on iPhone and on Android. It puts Fluent's address on
  the clipboard and says "Link copied. Paste it into Safari." (or "into your browser"). If the app's clipboard
  refuses, the message gives the address to type instead. Counted as `install.copyLink`.
- New icons: ⋮ (`more-vertical`) and a link. New copy in all four languages.

**Consequences.**

- Every Android learner in a browser tab has a way to install from Settings, and someone stuck inside Instagram has
  a way out even where the app hides Open in browser.
- Its size is measured with 0089 to 0091 (see 0091).
- Tested in Chrome with Android, Firefox for Android and Instagram user agents; not checked on a real Android phone.
