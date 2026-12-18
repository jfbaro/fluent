# 0017 Metrics and alerts: see problems before learners report them

**Current scope.** The original email alert plan and thresholds are superseded by
[0155](0155-alerts-reach-the-owner-off-email.md) and [0242](0242-owner-alerts.md). See
[0116](0116-faults-reach-admin-health.md) for Health. The proposed daily digest and rollout controls remain
unbuilt. Account saving follows [0114](0114-progress-is-kept-in-the-learners-account.md).

**Decision.** Fluent watches four kinds of signal, all in UTC ([0015](0015-server-time-is-utc.md)), and tells the
owner when one crosses a limit. Learning history stays on the phones
([0002](0002-learning-history-stays-on-the-device.md)): no signal contains a card, a rating or a note.

**What exists today.**

| Signal | Where it comes from | Where the owner sees it |
| --- | --- | --- |
| How the app behaves on phones: errors, launch time, saving a rating, audio start, frame pacing, by release, platform and installed or tab | Daily usage statistics from each phone ([0011](0011-usage-statistics.md)) | Admin › Usage |
| Sign-in health: codes sent, refused, limited, emails that failed, accounts created | `security_days` ([0014](0014-open-sign-up-and-abuse-protection.md)) | Admin › Overview |
| Every Worker request: status, duration, exceptions, `console` output | Workers Logs, on in `wrangler.jsonc` at a 10% sample, kept 7 days | Cloudflare dashboard › Workers › fluent › Logs |
| Requests, errors and CPU time per minute | Cloudflare's built-in Worker metrics | Cloudflare dashboard › Workers › fluent › Metrics |

The 10% sample keeps log volume inside the included allowance as traffic grows; it can rise to 100% for a while
when investigating.

**What comes next** (in [the backlog](../backlog.md), in this order):

1. **Alerts and a daily summary.** A scheduled job in the Worker emails the owner once a day (sign-ups, codes sent,
   failed emails, refused attempts, app errors, new tips) and at once, at most once a day per problem, when emails
   fail, the human check is unavailable, server errors spike or the daily cap is reached. A free outside uptime
   check calls the Worker every 5 minutes.
2. **Server metrics per route** in Workers Analytics Engine: requests, status, duration and D1 time for each API
   route, charted in Admin › Overview with the limits below.
3. **Health per release**: errors per 1,000 sessions, launches that failed and rolled back, and launch time, for
   each release side by side. This is what a staged rollout needs to decide
   ([0018](0018-staged-rollout.md)).
4. **Capacity**: D1 size and rows written per day, R2 storage, emails sent against the sending quota and Worker
   requests against the plan, each with a warning at 70% of its limit.

**Limits that raise an alert** (assumptions to confirm once there is real traffic):

| Signal | Alert when |
| --- | --- |
| Server errors (5xx) | Above 1% of requests over 15 minutes |
| API time | 95th percentile above 500 ms over 15 minutes |
| Sign-in emails | Any failure in an hour |
| App errors | Errors per 1,000 sessions double against the 7-day average |
| Launches that rolled back | Any, for a release in its first week |
| Capacity | 70% of any plan limit |
