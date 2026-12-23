# 0482 One person's last 7 days in Admin › People

Accepted on 21 December 2026. Builds on [0481](0481-fault-reports.md) (fault reports) and
[0401](0401-admin-lists-in-pages.md) (People's server search). Keeps [0011](0011-usage-statistics.md) and
[0114](0114-progress-is-kept-in-the-learners-account.md): no card, rating, memory state or note reaches an admin screen.
Amended by [0570](0570-usage-in-the-learners-store.md): the days come from the person's own store.

**Context.** The owner asked to search what happened, ideally per person: when a learner writes that something broke,
the owner wants to see that person's recent days and errors without reading every phone's report.

**Decision.** Each row in People gets **Last 7 days**, loaded only when opened, from
`GET /api/v1/admin/users/:id/activity`:

- each phone's day of the last 7 UTC days as counts: sessions, active minutes, the five screens opened most, how many
  faults, the release, the system and the browser;
- the person's fault reports of those days (0481), newest first, at most 60, each named by its fault.

Finding the person uses People's search by email, which already holds at a million accounts (0401). Both reads go
through the person's own index (`usage_days_by_user_day`, the unique index of `fault_reports`), so opening one costs
the same with a dozen learners or a million. Learners who switched usage sharing off show nothing, as everywhere else.

**Not chosen.** A free-text search over every report's message: it would read every row of the period, and Health
already groups reports by fault.

**Budgets.** The panel and its labels in four languages stay within the 77 KB of admin scripts (about 72.5 KB used)
and take admin styles from 8.8 to 8.85 KB gzipped. The list of reports is one component that Health and People share.

**Consequences.** People's lead says what an admin sees there. The daily rating counts in a usage day are not shown,
only sessions, time and screens.
