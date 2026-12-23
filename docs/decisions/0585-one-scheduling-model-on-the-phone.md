# 0585 The phone gets only the scheduling model it uses

**Accepted.** 23 December 2026. Extends [0035](0035-fsrs-on-the-phone.md) and [0455](0455-smaller-launch.md).

**Context.** Fluent schedules with FSRS-6. The library's `DefaultScheduler` picks its model by name, from FSRS-3 to
FSRS-7, so the build kept all six, and Vite put them in the file every phone reads before the first card. Five of them
never ran.

**Decision.** `scheduler.ts` puts the scheduler together from the library's own parts: its FSRS-6 model, its dates and
the seven steps `DefaultScheduler` uses, in the same order and with the same settings. No formula is copied. Scheduling a
card is now a plain function, because nothing is loaded by name any more.

**Older progress.** Every release so far used `ts-fsrs` 6.0.1 with FSRS-6, and a backup of another model is refused, so
no saved card needs one of the other five. Only the learning steps changed once: 1 and 10 minutes until 13 December
2026, 10 minutes since ([0057](0057-studying-never-stops-to-wait.md)).

**Proof.** A property test gives random histories to ours and to `DefaultScheduler` and compares every field of the card
after every rating, and the chance of recall, for every retention and longest interval an account can hold. It also goes
on from cards saved with the first releases' steps, kept on the phone, in the account or in a backup. A dropped step or a
changed setting that moves a schedule fails it. Before merging, the old file itself and the new one gave the same answer
to 640,454 ratings in 100,000 random histories.

**Consequences.** The launch scripts fall from 122.9 to 119.1 KB gzipped and all scripts from 215.2 to 211.3 KB. Their
limits come down from 123 to 121 and from 216 to 214. Saved cards keep their format and their dates. Choosing another
model is a new decision, as before, and now also one import. After an update of `ts-fsrs`, the same test says whether the
library's own scheduler changed.
