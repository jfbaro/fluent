# 0149 Count a swipe when its result arrives

**Decision.** Keep the motion and timing of 0111. Hold the displayed count at its previous value
before the save starts. Release it when that result arrives. A failed save or Undo cancels only
its own hold. Without a flight, including Reduce Motion, show the saved count immediately.

**Why.** The saved answer can reach the screen before the card has left. Subtracting it only
after departure made the number rise twice. The screen now tracks the few flights in progress.
Nothing changes in the saved answers.

**Cost.** The launch scripts measured 127.4 KB gzipped before and 127.6 KB with independent
holds. Allow 128 KB instead of 127.5 KB to keep overlapping flights and early Undo correct.
The total script budget stays the same.
