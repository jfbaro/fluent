# 0295 Hold every gesture to the phone's active refresh rate

Accepted on 18 December 2026. Extends [0025](0025-quality-and-security-checks.md)
and rules 31, 32 and 39.

The same pause costs twice as many frames at 120 Hz as at 60 Hz. Check the
99% target separately for each interaction, device and mode. Report the
slowest interval too. Run the same sequence in Chromium and WebKit. Only
Chromium offers our CPU slowdown and layout counters.

A Chrome trace on cb1c5fe8 showed layout when a swipe began and when the
release label appeared. Keep the card and its release text in stable stacking
contexts. This lets their transform and opacity change without rebuilding
those contexts. No permanent GPU layer request, timer or extra gesture handler.

[WebKit explains](https://webkit.github.io/explainers/animation-frame-rate/)
why a JavaScript callback cannot tell us when a frame reached the display.
The [Safari experiment](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit)
uses hidden scrolling to steer rendering. We will keep native scrolling,
accessible text and the phone's power controls. A higher callback count
alone cannot justify the extra work. Check presentation and touch response
on real phones before claiming smoothness.
