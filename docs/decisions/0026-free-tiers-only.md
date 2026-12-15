# 0026 Free tiers only

**Status.** Accepted, amended by [0046](0046-recorded-voice.md) (recorded audio on a free tier). One paid run of recordings
is an exception: [0092](0092-one-paid-run-for-english.md). Email codes go through Resend's free plan, from a domain the owner
pays for (about US$ 10 a year): [0107](0107-resend-emails-sign-in-codes.md).

**Context.** Fluent is a personal project with no revenue. The owner will not pay for services while it grows.

**Decision.** Every service Fluent uses stays on a free plan:

- Cloudflare Workers Free, D1 and R2 within their free allowances ([0019](0019-cost-ceiling.md)).
- The free `workers.dev` address, no custom domain ([0027](0027-workers-dev-address.md)).
- No email sending: sign-in codes are relayed by an admin ([0008](0008-sign-in-code-delivery.md)), and Sign in
  with Google is the free way in ([0022](0022-sign-in-with-google.md)).
- Google Cloud with no billing account.
- No recorded audio yet: the phone's own voice reads cards ([0006](0006-device-voice-until-recordings-exist.md)).
  ElevenLabs is paid and waits.
- Web Push with VAPID, which is free ([0024](0024-home-screen-and-reminders.md)).
- GitHub Free, and only free checks in CI ([0016](0016-repository-ci-and-no-regressions.md)).

**Consequences.** Some features wait for money: email codes to any address, a custom domain, recorded audio and
required checks on GitHub. Each one needs a new decision before it is turned on. When a limit is reached, Fluent
stops for the day rather than sending a bill.
