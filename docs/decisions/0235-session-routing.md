# 0235 Sessions live beside the learner’s progress

**Current scope.** Immediate revocation still applies to account APIs. Only recordings can use a previously
signed pass for up to five minutes ([0239](0239-clip-pass.md)). The hourly check reads the account and notes the
day's visit in one or two requests to D1 ([0571](0571-a-day-asks-d1-three-times.md)).

**Accepted.** Amends 0014, 0106 and 0234. A new cookie contains the account
id, a random token and an authentication code covering both. This prevents a
fabricated route from opening databases. Only the token fingerprint is stored.
Validate it inside the object, including on a save, and check again after a slow
upload. Administrative access always checks the current D1 role.

Find a token-only cookie in D1. Import it under the same account lock used for
blocking and signing out. Reissue it at the hourly renewal. Keep the old lookup
until it expires so a lost response can retry. A revoked cookie cannot start a
new session. Sign out everywhere and blocking also revoke old sessions that have
never visited this store.

Serialise sign-in and blocking per account. End local sessions before committing
a block. A failed block can require a fresh sign-in. A completed block leaves
neither generation signed in. Keep hourly activity and invitation days in D1.
Delete ended sessions after 30 days, including on a dormant store by alarm.
