# 0163 Let text grow and scroll the whole card when space runs out

**Accepted.** Extends 0048, 0060, 0130 and 0159.

Use the system body size as the reference for all type roles. One independent sample tells the existing
text fitter when to remeasure, even if the window stayed the same. Measurements run together after a size
change, never on each movement of a swipe. Keep words whole and let controls grow downward. Where choices
cannot fit side by side at their minimum size, make them full rows. Keep the selection visible.

Keep the rating cross in its usual position while there is room to read. Below two lines and their margins,
the expression and all four actions scroll together. This leaves the expression visible first. Vertical
movement scrolls, horizontal swipes and buttons still work. The shared layout rules bring compressed
learner styles to 13.2 KB, so allow 13.3 KB in place of 12.6.
