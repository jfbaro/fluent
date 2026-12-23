# 0571 A normal day asks the shared database three times

Accepted on 23 December 2026, for the same goal as [0570](0570-usage-in-the-learners-store.md). Amends
[0235](0235-session-routing.md), [0212](0212-invitation-rules.md) and [0116](0116-faults-reach-admin-health.md) in when D1 is read. Nobody sees a
difference.

**Context.** D1 answers one request at a time. Cloudflare's advice for a busy one is to send it fewer requests, not only
shorter ones. A learner's ordinary day waited for it 10 times, 11 with a reminder: the account, the visit, the
invitation rules and the owner's switches, each on its own, some of them again an hour later. At 670,000 learners a day
and a busy evening that is about 420 requests a second, near half of what one D1 answers when all goes well.

**Decision.** A normal day asks D1 three times, four with a reminder.

| Step of the day | Before | Now |
| --- | --- | --- |
| First save, which also notes the visit | 5 | 2 |
| Opening the account's details | 2 | 1 |
| Sending the day's statistics | 3 | 0 |
| Every later save in the hour | 0 | 0 |
| A reminder's next time | 1 | 1 |
| Each later hour of study | 2 | 1 |

- **One question for the account.** The hourly check reads the account and what the visit needs in one row, and the
  visit writes once, only on the first visit of a day.
- **The owner's choices are kept for a minute** by each copy of the Worker (`operations/settings.ts`): the sign-up
  choice shown to a learner, the invitation rules and whether phones send fault details. The copy that saves a change
  uses it at once, the others within a minute. What must hold at once still reads D1 itself: who may create an account,
  blocking, and everything the Admin shows.
- **A test keeps it there** (`tools/quality/daily-queries.test.mjs`): it plays the day through the real routes and
  compares each step with the table above. A change that adds a question has to change the table on purpose.

**Not chosen.** Read replicas of D1: they need a session API in every read, and most of these requests also wrote.
Moving accounts to the learner store: the unique address, blocking and People need them together.

**Consequences.** About 130 requests a second at the same peak. After the owner switches fault details off, a phone
may still send them for up to a minute.
