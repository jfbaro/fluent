# 0294 Keep the installation steps open when the browser catches up

Accepted on 18 December 2026. Extends [0292](0292-android-welcome-install.md)
and [0119](0119-harden-add-to-home-screen.md).

[The browser can offer installation at any time](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event).
If the learner has already opened the menu steps, keep them and Got it in place.
Offer Install as a separate action. Only a fresh tap opens the browser's
[confirmation](https://web.dev/articles/customize-install). Ignore extra taps while it answers.
Keep the menu route if the prompt fails. Respect a dismissal.

We checked pwa-install and PWABuilder. Both still depend on the browser's offer.
A second dialog and another download would leave the timing problem to us.
Keep our early listener and our translated, offline steps. Keep the phone support
rule in 0119 for navigator.install until we can verify it on our target phones.
