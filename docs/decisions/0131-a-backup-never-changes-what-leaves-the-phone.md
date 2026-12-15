# 0131 A backup never changes what leaves the phone

**Status.** Accepted. Recorded on 15 December 2026. Amends [0038](0038-backup-file-not-sync.md) and the restore part of
[0114](0114-progress-is-kept-in-the-learners-account.md). Found by the design audit of 15 December 2026 (C01, C04).

**Context.** A restore put the backup's whole settings record in place of the phone's. A file saved while Save
automatically and Share usage statistics were on, as they are by default, switched both back on when it was restored
on a phone where the learner had switched them off. The audit saw a sync request a few seconds later. Nothing said so,
and the learner had taken that permission back. The file also holds the private notes in readable JSON, and nothing
said that before it went to the share sheet.

**Decision.**

- **The phone's own choices stay.** Restoring keeps this phone's Save automatically (`autoSync`) and Share usage
  statistics (`shareUsage`) as they are, whatever the file says and however old it is. A phone that never chose keeps
  its default, not the file's value. The other settings come from the file, as before.
- **The restore says so.** The sheet before Restore adds one line: saving to the account and usage statistics stay as
  the learner set them on this phone.
- **The file says what it holds.** Account & backup and the backup offer on All done say the file includes the private
  notes and should be kept somewhere safe.

**Consequences.** A learner who switched saving off sends nothing after a restore until Save now, as 0114 promises.
Restoring a file on a new phone no longer copies these two choices across; the learner sets them on the new phone.
Regression R138 keeps it so.
