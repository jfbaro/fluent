# 0573 Search and cleanup take a very long table in slices

Accepted on 23 December 2026, for the same goal as [0570](0570-usage-in-the-learners-store.md). Amends
[0401](0401-admin-lists-in-pages.md) (how People searches) and [0236](0236-daily-cleanup.md) (how much a slice deletes).

**Context.** With millions of accounts three things that worked in one query stop fitting in D1's 30 seconds or in a
day of upkeep: finding part of an address, which reads every account; deleting the small rows each sign-in leaves, 500
every ten minutes; and a day's group of counts, which grew with every new counter or fault name.

**Decision.**

- **People** first looks for addresses that begin with what was typed, through the address index, so the usual search
  answers at once however many accounts there are. Then it looks for the text inside addresses, newest account first,
  20,000 accounts a query and at most 10 queries a request. When it has not found a page by then it says where it
  stopped, and the admin goes on from there by itself until there is a page or no more accounts.
- **The cleanup** deletes up to 5,000 rows a slice from the tables of rate limits, codes and Google sign-ins, whose rows
  are small, and 500 from the others. At a million learners a month that is a day's rows in a few hours.
- **A day's group keeps its 3,000 largest counts.** A normal day has fewer than half of that. The limit keeps a storm
  of different faults, or made-up names, from growing one row past the 2 MB D1 can store.

**Consequences.** A search for part of an address nobody has takes as long as reading every address, and shows that it
is still looking. The order of results has the addresses that begin with the text first.
