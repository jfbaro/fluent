# 0002 Learning history stays on the device

**Superseded by** [0114](0114-progress-is-kept-in-the-learners-account.md): progress is also kept in the learner's
account, switchable off. What stays on the phone alone is the learner's other settings, plan and usage statistics, and
private notes are still never sent to the editor.

**Decision.** FSRS memory, ratings, review history, plans, progress, private expressions and notes live only
in the learner's IndexedDB. The server never receives them. Moving to another phone uses the checksummed
backup file from Account & backup.

**Replaces.** Cache spec section 11.2 (D1 progress sync with an outbox) and acceptance test A21.
**Amended by** [0011](0011-usage-statistics.md) and [0024](0024-home-screen-and-reminders.md).

**Why.** It is the owner's standing decision and the mockup's Account & backup screen says so to the learner ("Your progress and private notes stay on this device").

**What still reaches the server.** The account's email, sessions, an expression the learner chose to share with
the editor (Keep private switched off: term, meaning and explanation language only), and daily usage statistics
without any card or text in them ([0011](0011-usage-statistics.md)), and for each phone that turns study
reminders on, its push address and reminder schedule ([0024](0024-home-screen-and-reminders.md)).
