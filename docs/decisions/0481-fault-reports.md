# 0481 Fault reports: the stack, a cleaned message and the last actions, kept 7 days

Accepted on 21 December 2026. Amends [0069](0069-error-counts.md) and [0116](0116-faults-reach-admin-health.md): an
error's message and the places its stack names now reach the server, cleaned on the phone and checked again on the
server. Amends [0236](0236-daily-cleanup.md) (a new table to clean, and a button to clean now). Keeps
[0011](0011-usage-statistics.md) (no card, note or typed text) and [0480](0480-spread-usage-uploads.md) (a busy site
asks phones to wait).

**Context.** The owner wants to see where Fluent fails on real phones with the whole stack, not one place, and what
the learner did just before. Health showed each fault as a kind, a one-word name and the first place in Fluent's own
code (0116), and the message was never kept because it can hold a note or an address (0069). The owner also asked for
a 7-day limit that a daily cleanup enforces bit by bit, a button to clean at once, and a way to look per person.

**Decision.**

- **What a report holds.** The first of each fault of a UTC day on a phone becomes a report: the fault as 0116 names
  it, when it happened, every place in Fluent's own scripts its stack names (file:line:column, at most 30, another
  site's or an extension's left out), its message cleaned on the phone, and the last 20 counters the learner added
  with how many seconds before the fault (for example `screen.study`, `rating.knew`). Counter names already hold no
  card or text (0011). The page's faults only: the service worker's stay counts, as before.
- **Cleaning the message.** Quoted text, addresses, links, codes of 24 characters or more and every number are
  replaced by a mark, letters outside plain ASCII by "?", and 200 characters are kept. What is left is the browser's
  own wording, such as "Cannot read properties of undefined (reading <text>)". The server cleans it again with the
  same code (`packages/shared/src/fault-reports.ts`) and drops any place or counter that does not fit its pattern.
- **When it goes.** The report is built in a module loaded only when a fault happens, kept in localStorage at once,
  and sent with the next upload attempt, 10 seconds later while the app stays open (0116), five a request, at
  `POST /api/v1/fault-reports`. Only while Share usage statistics and the owner's fault details are on; switching
  either off drops what waits. Report an issue sends the day's reports again, marked.
- **Where it is kept.** D1 table `fault_reports` (migration 0018), one row a person, day and fault. The server keeps at
  most 20 of one fault a day, and every report sent with Report an issue. A person's reports go when the account is
  deleted. A request is refused past 30 a person a day, and waits like statistics under High load mode or an
  overloaded database (0480).
- **Seven days.** The daily cleanup deletes reports received more than 7 days ago, 500 rows a slice, in the run that
  already exists (0236). **Clean up now** in Admin › Health runs up to five slices at once, at any hour, also after
  the day's run finished, and waits when the daily run holds the lease. It is written to the audit log.
- **Reading them.** Health's fault table gets **Examples**: the newest 20 reports of that fault in 7 days, with the
  account, release, system, browser, message, stack and last actions. A search per person follows in its own change.
- **Not chosen.** Workers Analytics Engine keeps data three months and cannot delete one person's rows. Workers Logs
  hold 0.5 GB a day on the free plan, only in the dashboard. A third-party error service adds a script and sends
  learners' data elsewhere.

**Cost.** At most 20 reports of one fault a day, so a fault met by a million phones still writes 20 rows a day,
about 4 KB each with indexes. A thousand daily learners with one fault each write about 1,000 rows a day, well
inside the free 100,000. The stack is file:line:column of minified code; Admin shows it as source code since
[0484](0484-private-source-maps.md) (private source maps).

**Budgets.** The module that builds and sends reports is its own download of about 1.2 KB, loaded at the first
fault; launch scripts grow by about 0.2 KB (the last actions and the calls) and stay within their budget. All learner
scripts go from 211.75 to 213.25 KB (about 1.5 KB used). The service worker grows by a few bytes and its budget goes
from 12.1 to 12.15 KB. Admin labels come in four languages; admin scripts stay within their 77 KB (about 71.9 KB used).
Health's examples sit beside the private messages of 0462, so admin styles go from 8.75 to 8.8 KB.

**Consequences.** The privacy page says what a report holds, in its four languages. The learner's own Settings copy
already says errors are sent. `docs/operations/health.md` says how to read a report.
