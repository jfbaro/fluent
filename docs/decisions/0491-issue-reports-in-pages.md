# 0491 Keep issue reports for 13 months, in a table of their own, read in pages

Accepted on 21 December 2026, at the owner's request. Amends [0462](0462-private-issue-reports.md) and
[0236](0236-daily-cleanup.md) for private reports. Taps on Report an issue keep their three months
([0150](0150-issue-attempts.md)).

Health showed the newest 100 reports of the chosen period, and reports went after three months. The owner wants the
list to work for 100 reports or for 50,000, and to keep each report 13 months. In `issue_attempts` the messages share
an index with every tap, so a page of messages would read past the taps, and keeping messages longer than taps would
make the cleanup read past the messages.

**Decision.**

- Migration 0019 gives sent reports their own table, `issue_reports`, with an index on the time they arrived. It moves
  the reports already kept there under the same key, so a retry of a lost receipt still finds its report.
- Health lists every kept report, newest first, 50 at a time, whatever the period chosen above it. Show older reports
  asks `GET /api/v1/admin/issue-reports?before=` for the next page, keyed by time and row as in
  [0401](0401-admin-lists-in-pages.md), so each page reads the same few rows however many reports there are.
- The daily cleanup removes reports older than 13 months, 500 at a time, along the same index. Deleting an account
  still deletes its reports. The privacy page says so in all four languages.

**Cost.** A migration on each site (one table, one index, a copy of today's few reports). A Worker from before this
decision reads no reports after the migration, so a rollback of the Worker shows an empty list until the Worker
returns. Reports stay ten months longer than before, with the account's email.
