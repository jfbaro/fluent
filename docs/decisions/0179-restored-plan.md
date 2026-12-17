# 0179 Count restored answers in today’s plan

**Accepted.** Two phones can choose different cards. A fresh phone already has
a plan when a file arrives. Extending it with due cards misses answers
whose next review is tomorrow or later.

When loading today’s ratings, rebuild if a visible answer falls outside
the plan. Count each answered card once, keep extra rounds and fill the
remaining places using the usual allowance (0082, 0148). Reuse the same
data after sync. No new read, network call or change to the backup format.
