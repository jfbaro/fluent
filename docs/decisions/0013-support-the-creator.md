# 0013 Support the creator

**Decision.** A single quiet line, "Made by Jean · Support Fluent", sits at the very bottom of Settings in caption
ink. It opens a sheet with one short note, the creator's Pix key with a Copy button and, if set, a link to a tip
page. Nothing appears during study, in notifications or after a session. The destinations are set in
`apps/learner/src/lib/support.ts`; while both are empty the line is hidden. Opening the sheet, copying the Pix
key and following the link are counted in usage statistics.

**Why.** The owner wants a subtle way for learners to tip, far from the daily experience.

**To confirm.** The Pix key and the tip page address.
