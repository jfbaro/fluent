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
Admin relay keeps the invitation-only flow working for a small audience until a domain is added.
Codes expire in 10 minutes and allow five attempts, each counted before it is checked so parallel guesses
cannot exceed the limit. A code signs in once. Requests are limited to 5 codes per address and 20 per network
address an hour, and 60 verifications per network address an hour (all lifted in `dev-log` mode, which is local only). Only HMACs are
stored, except the short-lived relay copy.
