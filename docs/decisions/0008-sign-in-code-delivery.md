# 0008 Sign-in code delivery

**Decision.** Sign-in stays as in the mockups: email, then a six-digit code. Delivery has three modes, set by the
Worker variable `OTP_DELIVERY`:

| Mode | When | Behaviour |
| --- | --- | --- |
| `email` | A sending domain is configured in Cloudflare Email Service | The code is emailed |
| `admin-relay` | No sending domain yet (default for a `workers.dev` address) | The code appears for administrators under People in `/admin` until it expires |
| `dev-log` | Local development only | The code is printed in the terminal |

**Why.** Cloudflare Email Service sends only from a domain onboarded in the account, and sending to arbitrary
recipients requires the Workers Paid plan. A `workers.dev` address on Workers Free has neither.
Admin relay keeps an invitation-only flow working for a small audience until a domain is added.
The email is written in the sign-in screen's language (the browser's, or the one chosen in Settings), falling back to
the browser's Accept-Language and then English, with a plain-text and a simple HTML version (`worker/src/mail/emails.ts`).
Codes expire in 10 minutes and allow five attempts, each counted before it is checked so parallel guesses
cannot exceed the limit. A code signs in once. Only HMACs are stored, except the short-lived relay copy.

**Amended by [0014](0014-open-sign-up-and-abuse-protection.md):** sign-up is open (an account is created when
its first code is verified), accounts can be blocked, and the limits and human check described there apply.

**Amended by [0107](0107-resend-emails-sign-in-codes.md):** `email` mode sends through Resend, from a domain verified
there, instead of Cloudflare Email Service, and a code for an address on a domain kept for examples and tests is
relayed, never emailed.
