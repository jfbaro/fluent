# 0038 A backup file instead of sync

**Amended by** [0114](0114-progress-is-kept-in-the-learners-account.md): the account keeps a copy of the progress
automatically, so the backup file is the second copy, for those who want one of their own.

**Amended by** [0131](0131-a-backup-never-changes-what-leaves-the-phone.md): a restore keeps the phone's own Save
automatically and Share usage statistics, and the file says it holds the private notes.

**Amended by** [0106](0106-no-phone-stays-behind-in-silence.md): a session lasts 180 days after its last use, and
the app renews its cookie once a day; an ended session offers Sign in again on All done.

**Status.** Accepted. Recorded on 13 December 2026; the choice predates the decision records.

**Context.** Learning history stays on the phone ([0002](0002-learning-history-stays-on-the-device.md)), but
learners change phones.

**Decision.** Settings › Account and backup saves a checksummed file through the phone's share sheet, and restores
it on another phone. Signing out locks the profile on the phone without deleting it. A session lasts 180 days.

**Consequences.** A learner who loses the phone without a backup loses their history. Settings shows the date
of the last backup. The server never stores history.
