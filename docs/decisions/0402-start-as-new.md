# 0402 On staging, an administrator can make an account start as new

Accepted on 21 December 2026, on the owner's word. Amends [0234](0234-learner-store.md) and
[0014](0014-open-sign-up-and-abuse-protection.md) (Admin › People). Production keeps
[0114](0114-progress-is-kept-in-the-learners-account.md), [0115](0115-one-rule-for-progress-conflicts.md) and
[rule 56](../commandments.md#6-offline-first) whole.

Jean wants to take an account that already studied on staging and see what someone new sees, such as the hand on the
first card. The automated journeys need the same. Until now the only way was a new address. Erasing the saved
progress on the server is not enough: each phone keeps its own copy and would send it all back.

**Decision.**

- Admin › People on staging has a box, **Start as new**, for each person. Pick one or several, then Start as new. It
  asks first and names every address. It cannot be undone.
- `POST /api/v1/admin/users/:id/start-as-new` erases the account's saved progress in one transaction of its learner
  store, with the old D1 copy and its rate limit row, and records a new request with a random id (table `erasure`,
  version 4 of the store's own schema; D1 does not change). The audit log keeps `user.startAsNew` with the address.
- A phone sends the id of the latest request it has applied (`erased` in the sync request). While the store holds one
  the phone has not applied, the store keeps nothing the phone sends and answers only `erased`. A sign-in answer names
  it too (`erasedProgress`).
- The phone then forgets the account: study, preferences, own expressions, photo, usage days, and what it has already
  shown once (the hand, the install note, the invitation to share). It signs out and opens on the welcome. That Fluent
  is installed and that the phone has reminders on are facts about the phone, so they stay, and so do the downloaded
  recordings.
- The account, its role, invitations, submissions already sent and the statistics already uploaded stay.
- A release from before this decision never sends `erased`. The store refuses its saves with 409 `PROGRESS_ERASED`, and
  it keeps everything on the phone until it updates.

**Only where people test.** `isTestSite` (`packages/shared/src/test-site.ts`) names staging's two addresses and a Worker
on this computer. The Worker asks it before it erases and answers 404 anywhere else, and Admin shows the boxes only
where the Worker allows it. The phone asks it again before it empties anything, so a wrong answer from a server cannot
erase a learner's phone in production. Tests check all three.

**Why the store decides.** Only the store sees every phone of the account. An erase that waited for each phone to agree
would let the first phone that saves before it hears put the old progress back.

**Limits.** A phone with automatic saving off starts as new at its next Save now or sign-in. Nothing changes on a phone
that stays offline until it connects. What it studied meanwhile goes as well. In a browser where the administrator is
also signed in, the learner app and Admin share one session, so starting as new there signs Admin out.

**Not chosen.** The first version of this change reset any learner's progress in production and kept the preferences. It
broke rule 56 for real learners, and the hand never came back. A flag on test accounts would have carried the same code
to production for no one's benefit.

**Tests.** `tools/quality/progress-sync-server.test.mjs` (the route, the store, production's refusal),
`tools/quality/progress-sync-devices.test.mjs` (two phones, offline study, sign-in, a second tab, an old release),
`apps/learner/src/lib/progress/progress-erase.test.ts` (what the phone forgets, and that production never does),
`tests/browser/admin.spec.ts` (the question and the audit) and `tests/browser/account-progress.spec.ts` (from a phone in
use to the hand on the first card).
