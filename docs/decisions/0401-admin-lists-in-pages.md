# 0401 Admin lists come in pages: People, Submissions, the audit log and the Usage learners

Accepted on 20 December 2026. Amends [0014](0014-open-sign-up-and-abuse-protection.md) (how People finds an
account) and [0237](0237-admin-analytics.md) (the Usage learners list). Keeps 0184: Submissions never show who sent
them. Goes with [0400](0400-health-from-day-totals.md). Amended by [0573](0573-long-lists-in-slices.md): a search
reads accounts in slices, the addresses that begin with the text first.

**Context.** The owner asked whether the admin still works with a million active learners. The lists did not:

- People read the newest 1,000 accounts and searched only those, in the browser. From the 1,001st account on, an
  older person could not be found.
- Submissions showed the newest 200 of a status and the audit log the last 100, with no way to see more.
- The Usage learners list added up every report of the period for every learner, then sorted them by reviews and
  skipped to the page asked for. Each page read the whole period.

**Decision.**

- Every list answers a page and a `next` cursor; the admin passes it back as `before` and shows **Show more** until
  `next` is null. The cursor names the last row shown (its time or day, then its id), so a page starts where the last
  one ended even when rows arrive in between. A cursor that is not one starts the list again.
- Every page walks one index in the list's own order and stops after its rows. Migration 0017 adds the indexes:
  accounts by (created_at, id), blocked accounts alone, submissions by (status, created_at, id) and by (created_at,
  id), and learners by their most recent report day.
- **People**: 50 accounts at a time, newest first. Everyone, This week and Blocked are asked of the server. A search
  finds every address that contains the words, in any case, with every character read as itself. It uses `instr`,
  not `LIKE`, because D1 refuses a `LIKE` pattern over 50 bytes and an address can be 254. It reads addresses
  newest first until it has a page, so a search that matches few people reads every address once: about a million
  rows, measured at 0.3 s in local SQLite for a million accounts. The screen asks a quarter second after the last key.
  The total comes from the counts Overview already keeps (0237), never from counting accounts.
- **Submissions**: 50 at a time. Waiting ones come **oldest first**, so the editor works through the queue from its
  start, and the note gives how many wait. Accepted and Rejected come newest first.
- **Audit log**: 100 events at a time, newest first.
- **Usage learners**: 100 at a time, ordered by the day of each learner's **most recent report**, newest first, no
  longer by reviews. Ranking a million learners by reviews would read every report of the period for every page. A
  page now picks its 100 learners from the per-learner table of 0014 and adds up only their reports.

**Consequences.** A page costs about the same for a dozen accounts or a million. On the real schema every list query
reads its index in order with no sort of its own (`tools/quality/admin-lists.test.mjs` checks each plan, and that the
pages join into the whole list). Searching People is the one read that can grow with the number of accounts; a prefix
search could use the address index, but finding part of an address is what the owner needs.

The busiest learners are no longer at the top of the Usage list; the totals and charts above it show where the
reviews come from. Creating the indexes of 0017 reads each table once at deploy: 0.5 s in local SQLite for a million
accounts, well inside D1's 30 seconds a query.

The paging controls and the server search add 0.7 KB to the admin scripts, which were already at their 76 KB limit.
The admin is online only and opened mostly on a computer, so its budget rises to 77 KB rather than drop a list the
owner needs at scale.
