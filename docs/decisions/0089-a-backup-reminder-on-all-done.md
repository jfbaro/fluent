# 0089 A backup reminder on All done

**Amended by** [0114](0114-progress-is-kept-in-the-learners-account.md): the reminder shows only when the progress has
not reached the account for a week.

**Status.** Accepted. Recorded on 14 December 2026. Part of the finishing touches of
[0075](0075-first-open-like-a-finished-app.md).

**Context.** A learner's history lives only on their phone ([0002](0002-learning-history-stays-on-the-device.md)).
Deleting the Home Screen app, losing the phone or letting Safari clear an unused site's data takes it all, and the
only protection, Settings › Account & backup › Save backup, is three screens away. Few people go there unasked.

**Decision.**

- **When.** After a finished session, once the learner has studied on 14 different days since their last backup (or
  ever, if there is none) and has saved none for 30 days, the All done card offers "Keep a copy of your progress":
  "Your progress is only on this phone. Save a backup to your files or email, so you never lose it."
- **One tap.** Save backup does what the button in Settings does (now one function, `saveBackup`): the share sheet on
  a phone, a download elsewhere. Saved, the offer goes and says "Backup saved."; a closed share sheet keeps it.
- **At most once a month.** Shown, the offer waits 30 days whatever the answer. It comes after the Home Screen and
  reminder offers and before the invitation to share, so All done still makes at most one offer.
- Counted as `backup.offered` and `backup.notNow`; a save counts `backup.export` as before. Days are read from the
  phone's own review log through its day index, at most 14 entries, and only when both quiet times are over.

**Consequences.**

- A regular learner is asked about once a month until they keep backups, and never if they save one at least monthly.
- New copy in all four languages. Its size is measured with 0088, 0090 and 0091 (see 0091).
