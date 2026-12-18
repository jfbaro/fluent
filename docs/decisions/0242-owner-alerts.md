# 0242 Tell the owner when service needs attention

Accepted on 18 December 2026. Implements 0155 and amends 0017.

Keep a small incident list and up to three owner devices in site settings.
Only the signed-in owner can register a device. A separate push worker
under Admin has no fetch handler. Use the existing reminder keys and a
private Telegram chat. An incomplete channel stays off. Health still
shows the last change for each problem. No addresses or codes go out.

Claim an alert in D1 before sending. Suppress repeats for an hour and
send one recovery. Run both deliveries together after the response. If
a subscription has gone away, send a separate prompt to Telegram so a
slow push service cannot delay the first warning. Only aggregate counts
leave the site. The clock and counters use UTC.

Check rates every ten minutes. Use changes in existing totals and count
successful code use after the answer. Avoid a write for every successful
request. Where the Worker cannot see an outage, use a separate scheduled
site and database probe. Keep its state outside D1. Leave it dormant
until the owner sets up the repository secrets. Never change a cap or
publish a release in response.

Use five server failures per ten minutes until there is a reliable
request denominator. The phone comparison uses errors per launch for
today against the previous week. The default monthly budget is 3,000
accepted code emails per site. Check the actual team quota before
enabling alerts. Allow 75.5 KB compressed for Admin with device
registration, incident status and the four translations. The learner
does not load this code.
