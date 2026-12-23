# 0237 Read exact Admin totals from Workers Analytics Engine

Accepted on 18 December 2026. Amends 0011, 0043, 0066, 0203, 0216 and 0236. Amended by
[0570](0570-usage-in-the-learners-store.md): the groups in D1 change in slices, not with each upload, and named lists read each
person's store.

[Analytics Engine can sample writes and reads](https://developers.cloudflare.com/analytics/analytics-engine/sampling/).
A phone can also replace yesterday’s report. Adding upload events would count
retries, miss corrections and lose older returns after
[three months](https://developers.cloudflare.com/analytics/analytics-engine/limits/).

Keep the original D1 transaction. Update small counts when a row changes.
After reminders the existing cron publishes anonymous totals to a separate
dataset for each site. Admin reads them through the SQL API. Verify the
complete snapshot, replace changed groups from D1 and use the same compact
counts if the snapshot is missing or damaged. Never estimate a missing number.

Keep identities, exports and fault details in D1. Index the stopped list.
Count active learners separately so a large list can be read in pages without
changing a total. The cost is extra work on writes and a read-only account
analytics credential per site. Neither phone uploads nor sign-in wait for
Analytics Engine. A rollback can still read the original tables.

On the 1,000-account binding (0203, 0216), cap Overview at 5 D1 reads and
Usage at 150, including the fallback. They took 4 and 147, down from 2,002
and 1,008. The first install includes its background report. Maintaining
the counts and indexes raised the earlier 32 reads and 31 writes to a
peak of 237 reads and 53 writes. Allow 240 and 53. Health already reads 8 rows after
0236, up from its limit of 4. Count those 8 explicitly. Charge opening the
fixture’s Admin session to setup. Backup still costs zero writes.
