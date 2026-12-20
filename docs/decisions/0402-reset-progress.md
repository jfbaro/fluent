# 0402 An administrator can reset a learner's progress

Accepted on 20 December 2026. Amends [0114](0114-progress-is-kept-in-the-learners-account.md),
[0115](0115-one-rule-for-progress-conflicts.md), [0234](0234-learner-store.md) and
[0014](0014-open-sign-up-and-abuse-protection.md) (Admin › People).

Jean wants to test Fluent from the beginning with an account that has already studied, and to do the same for a few
testers at once. Until now the only way was a new address. Deleting the saved progress on the server is not enough:
each phone keeps its own copy and would send it all back at its next save, so the old progress would come back.

**Decision.**

- Admin › People gets a box beside each person and, above the list, **Reset progress** with the number picked,
  **Select all shown** and **Clear selection**. One person or many: pick, then Reset progress. It asks first and
  names every address (the first eight and how many more) and what is erased. It cannot be undone. The button is
  off until someone is picked. The administrator can reset their own account too.
- `POST /api/v1/admin/users/:id/reset-progress` erases, in the account's learner store and in one transaction,
  every saved batch, the checkpoint and its parts, the folded batch ids and the upload count, and records a new
  reset with a random id and its time (table `erasure`, version 4 of the store's own schema; D1 does not change).
  The old D1 copy from before the learner stores and its rate limit row go too. The audit log records
  `user.resetProgress` with the address. Repeating it is harmless: each call is a new reset.
- What is erased: answers, card schedules, hidden cards, own expressions with their notes, Progress (estimates,
  chart), the level, the day's plan, Listen's place and what waits to be saved. What stays: the account, its
  sign-in and sessions, invitations, the photo, usage statistics, submissions already sent, and the learner's
  preferences. The synced study settings (new cards a day, topics, retention, longest interval) stay on each phone
  and are sent again by its next save, so a new phone still gets them.
- A phone sends the id of the latest reset it has applied (`erased` in the sync request). While the store holds a
  reset the phone has not applied, the store keeps nothing the phone sends and answers only `erased`. The phone then
  stops study, Listen and sync, erases its copy in one transaction, opens the account again on the first card and
  says "Your progress was reset for this account, so you start again from the beginning." Its next save starts from
  nothing. So what a phone studied offline before it heard of the reset is erased as well: it belongs to the old
  progress.
- A sign-in answer names the reset (`erasedProgress`), so a phone that signs in again erases its copy before the
  first card. A new phone has nothing to erase and says nothing.
- Another tab of the same phone notices at its next round that the copy was erased, and opens the account again.
- A release from before this decision never sends `erased`. On a reset account the store refuses its saves with 409
  `PROGRESS_ERASED`; such a phone keeps everything on the phone and tries again in an hour (0114), until the update
  arrives at a navigation. Accounts that were never reset work as before for every release.

**Why the store decides.** Only the store sees every phone of the account. An erase that waited for each phone to
agree would let the first phone that saves before it hears put the old progress back. With the reset id the store
can tell a phone that erased from one that did not, whatever order they come in.

**Limits.** A phone with automatic saving off erases at its next Save now or sign-in, not before. A second tab that
had not run a round yet when the first tab erased keeps what it shows until it is opened again; what it saves from
then on is new progress. Nothing on a
phone that stays offline changes until it connects. The learner is not told by email.

**Not chosen.**

- Deleting the server's copy only: the next save of any phone brings it all back.
- A tombstone per card: much more data, and own expressions and settings would need their own.
- A new account id: invitations, the photo, usage history and the audit trail are tied to the id.
- A Reset button on every row: with Make admin and Block, three actions squeezed the addresses on a computer and
  stacked under each person on a phone, and a red action in every row is easy to tap by mistake. Picking then one
  button covers one person and many.

**Privacy.** The admin still sees no rating, memory or note (0114): the route answers only whether it worked, and
the audit names the account, not what it held.

**Sizes.** Measured with `npm run check:size`: learner launch scripts 138.1 to 138.5 KB (budget 138.25 to
138.75), learner scripts 210.8 to 212 KB (211 to 212.5), admin scripts 76.7 to 78.5 KB (77 to 79), admin styles
8.7 to 8.8 KB (8.75 to 9), offline release 5215 to 5218 KB (5216 to 5219). The erase itself
(`progress-erase.ts`, under 1 KB) loads only when an answer names a reset.

**Tests.** `tools/quality/progress-sync-server.test.mjs` (the route, the store and every answer),
`tools/quality/progress-sync-devices.test.mjs` (two phones, offline study, sign-in, a second tab and an old release),
`apps/learner/src/lib/progress/progress-erase.test.ts` (what an erase keeps), `tests/browser/admin.spec.ts` (the
question, one and two accounts, the audit) and `tests/browser/account-progress.spec.ts` (a phone and a new phone
after a reset).
