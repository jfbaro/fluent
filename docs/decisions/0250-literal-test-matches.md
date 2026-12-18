# 0250 Match test messages literally

Accepted on 18 December 2026. Extends [0205](0205-full-repository-security.md).

A valid address containing a vertical bar made the local test reader count
other people's codes. Parse each log entry once and compare the address
literally. Require the exact Telegram test endpoint. Check only the body
of a generated email for visible text and reject a style block there.

The tests depend on the known log and message formats. A format change
must update the check. Live sign-in, email and alerts are unchanged.
