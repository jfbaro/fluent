# 0150 Show attempts to report an issue in Health

**Amended by [0462](0462-private-issue-reports.md).** A private message can now follow a tap.
The rules here still apply to the tap, including the anonymous count. The GitHub form is retired.

**Decision.** Keep the GitHub form and the report.opened counter (0044). The owner needs to notice
a problem even when the form never opens. Record a tap separately, never claim a report was filed.
Health shows the 100 most recent rows in the selected period.

**Privacy.** This amends 0011, 0064, 0066 and 0116 for this deliberate action. With usage sharing on,
send the account, tap time, release, interface language, platform and Home Screen status. Use the
upload's browser and system as in 0116. Include up to five fault groups from today and yesterday
in UTC, excluding local-only days. Respect the owner's diagnostics switch and use the existing
fault allowlist. No free text, issue content, card, rating, progress or note. Progress (0065) is unchanged.

With sharing off, the owner still needs to know how often people try. Send only a fresh random key
per tap, without credentials or a referrer. Store only that key and the UTC day received. Never read
the session or retain device headers in the report. Health groups these counts by day. Cloudflare
still handles ordinary request headers. The privacy page and the switch explain the exception.

**Delivery and cost.** Save locally before GitHub opens. Retry on connection, launch, return or the
hourly usage check. A repeated key counts once. Switching off removes details from waiting attempts.
One indexed D1 row per tap, now cleaned up after three calendar months (0236). Deleting the account
deletes its linked reports. An offline tap can arrive late. A page closed immediately may miss
the recent faults, and a full phone can refuse to store the tap.

With the mail shortcut gone (0221), this adds about 0.6 KB to learner
scripts and 1.1 KB to Admin. Share ceilings of 135 KB on launch, 201.5 KB
for all learner scripts, 14.25 KB for styles and 69.5 KB for Admin with
the word fitter. Migration 0010 remains free and independent of 0011.
