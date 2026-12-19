# 0107 Resend emails sign-in codes

**Current scope.** See [0147](0147-the-code-emails-header-and-tracking.md) for the delivered message format.
The unpaced path is superseded by [0240](0240-paced-mail.md) and [0241](0241-high-load.md). The new-address
cap and new-account pace are separate ([0243](0243-sign-up-pace.md)).

**Status.** Accepted. Recorded on 14 December 2026. Amends [0008](0008-sign-in-code-delivery.md) (what sends the
email in `email` mode), [0014](0014-open-sign-up-and-abuse-protection.md) (the owner alert, the error a learner
sees when the quota is used up) and [0026](0026-free-tiers-only.md) (email sending, and one paid domain used only to
send it; the app stays on its `workers.dev` address, [0027](0027-workers-dev-address.md)). Amended by
[0121](0121-sign-in-emails-for-mail-apps-that-find-codes.md) (the email's wording and how its code is written).

**Context.** Fluent has never emailed a code. In `email` mode the Worker sent through Cloudflare Email Service, which
emails any address only on Workers Paid, and Fluent stays on free plans ([0026](0026-free-tiers-only.md)). So both
sites relay codes (`admin-relay`): only people the owner invited can sign in without Google, and the owner passes each
code on by hand. The owner wants people without a Google account to get their code by email, in a Fluent email in the
language of their browser, and already has a free Resend account. Resend's test address, `onboarding@resend.dev`,
delivers only to the Resend account's own inbox (any other address is refused with 403), so emailing learners needs a
domain of the owner's verified in Resend. The owner chose to register one (about US$ 10 a year at Cloudflare
Registrar) and to send from a subdomain kept for Fluent, such as `auth@fluent.<domain>`.

**Decision.**

- **`email` mode sends through Resend's HTTP API** (`worker/src/mail/resend.ts`), from `Fluent <SENDER_EMAIL>`, with the
  secret `RESEND_API_KEY`: a key with sending access only, for that domain only. Cloudflare Email Service and its
  `send_email` binding are removed. Resend's free plan is 100 emails a day and 3,000 a month for the whole account,
  both sites together, at most 10 requests a second.
- **Each email carries an idempotency key** (`sign-in-code/<challenge id>`), and the Worker tries once more, a second
  later, after a dropped connection, a busy second or a Resend outage; the key makes sure that try never delivers a
  second email. Nothing Resend refuses for good is tried again.
- **When the daily or monthly quota is used up**, the request answers 503 `EMAIL_QUOTA_REACHED`, the learner reads that
  no more codes can be emailed today, and Overview counts `email.quotaReached` beside `email.failed`. The default
  daily cap on codes to new addresses stays 200; with Resend's free plan the owner sets it well under 100 in Overview,
  which says so in `email` mode.
- **An address on a domain kept for examples and tests** (`example.com`, `.net`, `.org`, and `.test`, `.example`,
  `.invalid`, `.localhost`) is never emailed: no mail server answers, and each bounce counts against the domain's
  standing with Resend (a bounce rate over 4% pauses sending). Its code is kept for relay, as in `admin-relay`. This
  keeps staging's test learner, `site-check@example.com`, signing in at every deploy (`tools/release/check-site.mjs`)
  once staging emails codes.
- **The email** is the one 0008 describes, in the screen's language, then the browser's, then English, with a
  plain-text part. It now opens the inbox preview with what to do, shows Fluent's mark and colours, follows a dark
  setting in mail apps that support one, ends with the welcome's tagline, and still has nothing to click and no
  image to fetch, so it cannot be mistaken for a link to a fake sign-in page and tells no one when it is opened.
- **Setup refuses Resend's test address** and reads the key from a file (`~/.config/fluent/resend-key`, or
  `--resend-key-file`), never from the command line, where npm echoes it. `--sender` turns `email` mode on;
  `--otp-delivery admin-relay` turns it off. On a Worker that exists, the key is stored before the deploy that turns
  email on. Staging and production use the same sender and hold the same secret name (decision
  [0077](0077-staging-runs-like-production.md)).
- **`npm run email:test`** sends one sign-in email with a made-up code from the owner's computer. It works with the
  test address before the domain is verified (to the owner's own inbox only), and proves the domain and key before a
  site is switched.
- **The privacy page** names Resend as the service that delivers a code by email.

**Consequences.** Until the domain is verified and setup is run on both sites, nothing changes: codes stay relayed.
After it, anyone can sign up with an email code, within 0014's limits and Resend's quota. A learner's address and the
code reach Resend, which keeps its own delivery logs. If Resend is down, or the quota is used up, Continue with Google
still works. Moving the app itself to the new domain is a separate choice: it would change the address installed apps
live at.
