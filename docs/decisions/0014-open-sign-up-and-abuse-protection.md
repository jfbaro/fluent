# 0014 Open sign-up, blocking, and protection against abuse

**Current scope.** The original two sign-up positions are superseded by
[0157](0157-fluent-can-be-by-invitation.md) and [0212](0212-invitation-rules.md). See
[0235](0235-session-routing.md) for sessions, [0240](0240-paced-mail.md) for codes, [0241](0241-high-load.md)
for resends, [0242](0242-owner-alerts.md) for owner alerts and [0243](0243-sign-up-pace.md) for optional
account pacing.

**Decision.** Anyone can create an account by confirming a code sent to their address; the owner can block an
account later. Sign-in is protected in layers that a real learner does not notice. Supersedes the
invitation-only rule of [0008](0008-sign-in-code-delivery.md); delivery modes stay as 0008 describes.

**Accounts.** A code can go to an address with no account. The account (role learner) is created when that code
is verified, so a script that only asks for codes creates nothing. Until then the server keeps only an HMAC of
the address. `users.status` is `invited`, `active` or `blocked`. Blocking ends every session at once and the
address gets no more codes. Studying keeps working on the phone, because learning history never depended on
the server ([0002](0002-learning-history-stays-on-the-device.md)). Unblocking lets the person sign in again with a new code.

**Sign-up modes** (Admin › Overview): Open, Paused (new addresses get no code; accounts sign in as usual) and
Invite only (only addresses added under People). The sign-in screen says when sign-up is paused or invite only.
Since [0045](0045-sign-up-red-button.md) the admin chooses only Open or Paused, with one red button; Invite only is
what applies to email codes while an admin relays them.
The answer to a code request is the same whether or not the address has an account, is blocked, or arrived while
sign-up was closed. Admin relay delivery is always invite only, because a relayed code needs someone the owner knows.

**Protection, in the order a request meets it.**

| Layer | What it stops | What a learner sees |
| --- | --- | --- |
| Cloudflare's automatic DDoS protection, and one WAF rate limiting rule on `/api/v1/auth/*` (deploy guide) | Floods, before they reach the Worker | Nothing |
| Workers Rate Limiting binding per network: 20 sign-in requests a minute, 600 other requests a minute | Floods that reach the Worker, before any database write | Nothing |
| Human check: Cloudflare Turnstile, invisible unless Cloudflare wants one tap, on the email screens only | Scripted code requests | Usually nothing |
| Per address: 1 code a minute, 5 an hour, 10 a day. Per network: 30 codes and 10 new addresses an hour, 60 code checks an hour | Inbox flooding, code guessing, sign-up bursts | "Try again in …", and a Resend countdown |
| Per browser: codes for 2 addresses, then 15 minutes counted from the second; resends to those addresses do not count | One browser spraying codes across many addresses | Nothing in normal use, resends included; a third address within 15 minutes waits |
| Daily cap on codes to new addresses (200 by default, set under Overview); codes to existing accounts are never counted against it | Burning the email quota so real people cannot sign in | New sign-ups wait until midnight UTC; the owner gets one email |

A network is an IPv4 address or an IPv6 /64, so a script cannot escape a limit by changing addresses on one
connection. A browser is a key the Worker signs and keeps in an HttpOnly cookie (`__Host-fluent_browser`, 400
days); it is made only for a request that passed the human check and costs no storage until the browser asks
for a code. A script that throws the key away is a new browser each time, so it must pass the human check for
every code and still meets the network limits; the per-browser limit is what stops a real browser, or a bot that
keeps one, from spending the email quota across many addresses. It counts addresses, not codes, so a learner who
resends to their own address after a typo never meets it; resends stay under the per-address limits. Only
requests that passed every other limit count, and an address that was refused never counts as used. Each code allows 5 guesses and an address gets at most 10 codes a day: at most 50 guesses a day, or
about 1 in 20,000 for one address. When Cloudflare cannot be asked about a human check, existing accounts still
get their code and new addresses are told to try again in a minute. Events are counted per UTC day
(`security_days`) and shown under Admin › Overview; nothing about a person is stored with them.

**Why.** Sign-up without an invitation removes the biggest step between hearing about Fluent and studying.
The costs of open sign-up fall on the email quota and the sending domain's reputation, not on the learner data,
which stays on phones; the layers above bound both. Turnstile is free on Cloudflare's Free plan, runs before an
email is sent, and stays invisible for most people, unlike a puzzle. The in-memory limiter keeps floods from
becoming database writes, which the earlier D1-only limiter did not.

**Local development and tests.** The local dev server is plain http, where Safari keeps no Secure cookie, so in
`dev-log` the cookies drop the `__Host-` prefix and Secure; everything else is the same. `npm run dev` turns the
human check on with Cloudflare's published test keys;
the Worker reproduces their answers without the network in `dev-log` mode. In `dev-log`, limits apply only to
requests that carry `X-Fluent-Test-Network`, so the browser tests can exercise every limit while ordinary local
work is never slowed. `dev-log` is never deployed (setup refuses it).

**Assumptions to confirm.** The limits and the 200-a-day cap above, including two addresses per browser every 15 minutes. The country an account signed up from is
kept as Cloudflare's two-letter code, to spot waves of sign-ups. Open sign-up requires email delivery, which
requires a sending domain and Workers Paid ([0008](0008-sign-in-code-delivery.md)).

**Amended by [0107](0107-resend-emails-sign-in-codes.md):** emails go through Resend's free plan (100 a day for both
sites), so the owner sets the daily cap well under that; a used-up quota answers `EMAIL_QUOTA_REACHED`, which the
learner reads as no more email codes today.
