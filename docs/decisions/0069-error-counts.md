# 0069 Count errors without sharing exception text

**Accepted 13 December 2026.** Amends the error list in [0011](0011-usage-statistics.md).

An exception can contain a private note, a URL or a sign-in detail. Count script errors and
unhandled promise rejections. Never collect their text, stack or file path. Omit old error
lists before upload. On receipt and when reporting old rows, derive labels from the two counters.

The admin loses individual stack locations. Reproduce a problem locally with test data.
Older clients may still send messages until they update. Existing database rows age out under
the ordinary retention policy. This change does not erase them.
