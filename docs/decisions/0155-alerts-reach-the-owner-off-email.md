# 0155 Alerts reach the owner by push and Telegram, not only by email

**Current scope.** Implemented with the thresholds and channel rules in [0242](0242-owner-alerts.md). The
outside check needs separate configuration. The proposed daily email is not scheduled.

**Status.** Accepted. Recorded on 16 December 2026; the owner chose both channels. Amends step 1 of
[0017](0017-metrics-and-alerts.md), which sent alerts by email only. Implemented by [0242](0242-owner-alerts.md). The proposed thresholds come from
0017 and [scale](../operations/scale.md) section 14.6, to confirm with real traffic.

**Context.** 0017 planned to email the owner when something breaks. Email is one of the things that can break (Resend
down, quota used up, the sending domain in spam), and then the alert about it would never arrive. The owner asked for
another way, ideally a notification on their own iPhone, and Telegram as well, as long as both stay simple and
reliable and do not make the code more complex.

**Decision.**

- **Two channels, sent together:** Web Push to the owner's iPhone (the main one) and a Telegram bot (the backup).
  Email stays for the daily summary only.
- **One function, `notify(env, alert)`**, sends the same short message to both at once and waits for neither. A failure
  on one never stops the other. A push subscription the push service says is gone is removed, and the Telegram message
  then asks the owner to turn alerts on again.
- **Push** reuses what reminders already use: the VAPID keys and `sendPush` in `worker/src/reminders/web-push.ts`. The admin,
  added to the iPhone's Home Screen (iPhone sends Web Push only to Home Screen web apps), gets an "Alerts on this
  iPhone" switch and a tiny service worker that only shows the notification and opens Admin › Health; it caches
  nothing, so the admin stays online-only. Subscriptions live in `app_settings`, at most three devices: no migration.
- **Telegram**: two secrets, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`, on both sites like every other setting
  ([0077](0077-staging-runs-like-production.md)); staging's messages start with "Staging".
- **No storm:** each kind of alert at most once an hour, one "back to normal" message when it clears, every alert also
  listed in Admin › Health. An alert carries the kind, a count and a link to Admin; never an address, a code or a
  learner's data.
- **Checked in the 10-minute cron** from counters the Worker already keeps, and sent after the answer
  (`waitUntil`), so no learner's request waits for an alert.
- **Fluent down** cannot be reported by Fluent: a scheduled GitHub Actions workflow opens the site and the health route
  every 15 minutes and sends Telegram a message when either fails (0017's outside uptime check).

**Considered.** WhatsApp through Meta's Cloud API: needs a business account and number, an approved template and a
charge for every message a business starts (since July 2025); through Twilio, Twilio's fee as well. Pushover
(US$ 4.99 once) and ntfy.sh (a guessable topic is readable by anyone): fine, but one more service with no gain over
Telegram.

**Consequences.** One small module and a toggle in Admin; no new table, service or paid plan. If Apple's push and
Telegram both fail at once, Admin › Health still lists the alert.
