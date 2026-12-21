# 0429 Measure the translation when the lines switch

**Accepted.** Keeps the motion in [0118](0118-translation-assistance-in-english.md).

When a busy Mac checked the card after the Translate tap returned, it saw only the entering lines.
The outgoing lines hide after 140 ms. Capture the real CSS transitions in the browser as the card
changes language, then inspect them from the test. Keep all three properties, the 400 ms limit,
the reduced motion limit and the two-frame check. No change to what the learner sees.
