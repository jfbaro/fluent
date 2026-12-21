# 0069 Count errors without sharing exception text

**Accepted 13 December 2026.** Amends the error list in [0011](0011-usage-statistics.md). Amended by
[0116](0116-faults-reach-admin-health.md) and [0481](0481-fault-reports.md): a fault report now carries the message,
cleaned on the phone, and the places in Fluent's own scripts.

An exception can contain a private note, a URL or a sign-in detail. Count script errors and
unhandled promise rejections. Never collect their text, stack or file path. Omit old error
lists before upload. On receipt and when reporting old rows, derive labels from the two counters.

The admin loses individual stack locations. Reproduce a problem locally with test data.
Older clients may still send messages until they update; the Worker drops them on receipt. Nothing
deletes old `usage_days` rows, so migration `0008_usage_days_without_error_text.sql` removes the text
already stored and keeps every count. On the phone, the next time a day is stored its old text goes
too, and an upload never carries it.
