# 0008 Sign-in code delivery

**Decision.** Sign-in stays as in the mockups: email, then a six-digit code. Delivery has three modes, set by the
Worker variable `OTP_DELIVERY`:

| Mode | When | Behaviour |
| --- | --- | --- |
| `email` | A sending domain is configured in Cloudflare Email Service | The code is emailed |
| `admin-relay` | No sending domain yet (default for a `workers.dev` address) | The code appears for administrators under People in `/admin` until it expires |
| `dev-log` | Local development only | The code is printed in the terminal |

**Why.** Cloudflare Email Service sends only from a domain on Cloudflare. A `workers.dev` address has none.
Admin relay keeps the invitation-only flow working for a small audience until a domain is added.
Codes expire in 10 minutes and allow five attempts; only HMACs are stored, except the short-lived relay copy.
