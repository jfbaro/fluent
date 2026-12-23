# 0022 Sign in with Google

**Current scope.** The device-only claim was superseded by [0114](0114-progress-is-kept-in-the-learners-account.md). Google proves the address.
Only the learner’s authenticated sync exchanges private progress. Admin access follows [0029](0029-sign-in-methods.md).

**Decision.** The learner and the admin offer "Continue with Google" below Send code, when the Worker has a
Google OAuth client (`GOOGLE_CLIENT_ID` and the secret `GOOGLE_CLIENT_SECRET`). Email codes stay as
[0008](0008-sign-in-code-delivery.md) and [0014](0014-open-sign-up-and-abuse-protection.md) describe. A Google
account signs in to the Fluent account with the same address, or creates one; it is the same account whichever
way the person signs in.

**Why.** Email codes need a sending domain and, to reach any address, Workers Paid. Until then codes are relayed
by an admin, so sign-up is invitation only. Google confirms the address itself, costs nothing (a Google Cloud
project and OAuth client need no billing account, and the `openid email` scopes need no review), and works on the
free `workers.dev` address. Most learners already have a Google account on their phone.

**How it works.**

| Step | What happens |
| --- | --- |
| Tap Continue with Google | The app makes a random handoff secret, keeps it in localStorage and sends it to `POST /api/v1/auth/google/start`, which stores only its HMAC with a new attempt (10 minutes), a PKCE verifier and a nonce, and answers with Google's address. The app goes there. |
| Google answers | `GET /api/v1/auth/google/callback` takes the first answer for the attempt (a repeat only redirects: iOS can load it twice), exchanges the code with PKCE and the client secret, checks the ID token's issuer, audience, expiry, nonce and `email_verified`, and records the outcome. It sets no cookie, then sends the person to `/sign-in/google` (or `/admin/`). |
| The app collects | `POST /api/v1/auth/google/collect` with the handoff secret returns the account and the session cookie, once. Until Google has answered it returns 202. |

The session is collected by the app that started the attempt, not by whatever browser view Google returns to. On an
installed iPhone app, Google can open in a sheet that does not share the app's cookies or storage; that sheet shows
"You're signed in with Google, go back to Fluent", and the app collects the session when it is shown again. The same
secret stops anyone else's browser from collecting a sign-in, or from slipping their account into someone's app.

**Rules carried over.** A blocked account cannot sign in. A new address is accepted only when the sign-up mode the
owner chose is Open. Unlike codes, the mode the owner chose applies even while codes are relayed by an admin,
because Google, not an admin, confirms the address. The daily cap does not apply: it protects the email quota,
which Google sign-in does not use. Google requests are covered by the edge limiter on `/api/v1/auth/*`, and a
network can start 30 attempts an hour. Outcomes are counted per UTC day (`google.signedIn`, `google.cancelled`,
`google.unverified`, `google.signUpClosed`, `google.blocked`, `google.failed`) and shown under Admin › Overview.

**What Google sees and keeps.** Only the address is used. The scopes are `openid email`; no name, picture or
Google ID is stored. Learning history still never leaves the phone ([0002](0002-learning-history-stays-on-the-device.md)).

**Trade-offs.** The ID token's signature is not checked, because it comes straight from Google's token endpoint
over TLS (OpenID Connect Core 3.1.3.7). An address Google marks as verified is trusted like a confirmed code,
including addresses outside Gmail. Without brand verification, which needs a domain the owner controls, Google's
consent screen shows the Worker's address instead of the name Fluent. Only the sign-in screens change; the
button sits below Send code so the mockup's layout stays as it is when Google is not configured.

**Local development and tests.** With `dev-log` delivery and no Google client, the Worker serves a stand-in for
Google's account chooser at `/api/v1/auth/google/dev-account`, where a test types the address Google would
confirm; addresses starting with `unverified` act as unconfirmed. Everything after Google's answer is the
production code. `tests/browser/google-sign-in.spec.ts` covers the journeys.

**The admin takes Google only** ([0029](0029-sign-in-methods.md)), and a passkey made for it since
[0535](0535-passkeys-for-the-admin.md). The owner is the admin's only user, so `/admin` accepts only sessions signed in
with Google (`sessions.method`, migration 0007); a session from an email code is told to continue with Google, and
the admin shows no code form. Break glass: `npm run admin:break-glass` on the Mac sets `adminCodesUntil` in
`app_settings` for up to four hours (one by default), during which the admin shows a code form and accepts code
sessions, and prints the relayed code from D1. The learner app keeps both ways to sign in.

**Privacy policy.** Publishing the Google client needs a home page and a privacy policy. The Worker serves
the policy at `/privacy` (`worker/src/privacy.ts`, its words in `privacy-policy.ts`), outside the learner app, and the service worker leaves it to
the network. Keep it in step with what the server stores.

**Setup.** [docs/operations/google-sign-in.md](../operations/google-sign-in.md).
