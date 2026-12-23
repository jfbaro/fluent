# 0542 The text fitter measures the page once at start

Accepted on 23 December 2026. Refines [0312](0312-text-size-through-navigation.md).

The fitter that keeps text inside its space watches a hidden sample and the page with one size observer
(0312). An observer reports the size it starts with as if it had just changed. So the fitter measured every fitted
label and heading a second time, a frame or more after the first card was on the screen, although nothing had
changed size. Each of those passes tries many trial sizes in a row, which shortens and lengthens the text under the
learner's finger. Found as a Safari test that scrolled the front of the first card on the smallest phone in the
moments after it appeared: the scroll ended up short of the end in about one run in ten, on `main` too (R91).

The fitter now reads the sample and the page once when it starts, sets the large text mark from them, and measures
at that point, before any label exists. The observer's first report is ignored when the sizes are the ones just
read. A real change of the page, the sample or the fonts measures again, as 0312 says. Nothing a learner sees
changes, and the first card does one pass of work less after it appears.

R91 passed 50 of 50 runs in Safari after the change. Before it, it failed about one run in ten.
