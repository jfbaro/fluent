# 0459 Count activity on the calendar of the phone showing Progress

Accepted on 21 December 2026. Clarifies [0015](0015-server-time-is-utc.md),
[0065](0065-progress-shows-the-learner-their-own-use.md) and 0191.
Keeps the history rules of 0114 and 0115.

A rating at 8:45 in Tokyo is from 20:45 the previous evening in São Paulo.
On a phone in São Paulo, Today could show that rating while the week
showed a total of one and seven empty bars.

Use the time of each rating and the current phone’s calendar for the
period, bars, days studied and first eligible attempt per card per day.
Keep 24 clock labels in Today. An hour skipped in spring has no ratings.
Both occurrences of an hour in autumn count in its one bar. The table
names those same hours in the interface language.

Each estimate already has a study date. Compare with the past estimate
closest to 30 calendar days ago, taking the earlier one in a tie. Say how
many days actually passed. A gap in study can put the nearer date on
either side of the target.

Keep the selected period on return. Refresh the report when the local
day changes or the phone takes in answers from the account. Show local
history immediately even if a save is running. Group incoming changes
until that save finishes.

The rating’s original day stays in the history. This changes no schedule,
saved estimate, backup, account message or ranking shared with Listen.
