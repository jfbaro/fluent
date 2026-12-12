# Deploy and operate

## Requirements

- macOS with Node 22 or newer (`node -v`), npm, Python 3.9+ and `ffmpeg` (audio only).
- A Cloudflare account. Workers Free, D1 and R2 are enough for an invitation-only audience.

## Current state of the account (12 December 2026)

- D1 `fluent-core` exists (id in `.fluent/deployment.json`) with migrations 0001 to 0003 applied and
  jfbaro@gmail.com allowlisted as administrator. Setup reuses it; later migrations apply on deploy.
- R2 is not enabled on the account yet: Cloudflare dashboard › R2 Object Storage › enable. Setup creates the
  bucket `fluent-objects` after that.
- No Worker named `fluent` and no domain yet.

## First deployment

```bash
cd ~/Documents/Fluent-app
npm install
npx wrangler login                                    # opens Cloudflare in the browser; approve access
npm run setup:cloudflare -- --owner you@example.com   # your address becomes the first administrator
```

`setup:cloudflare` creates the D1 database `fluent-core` and the R2 bucket `fluent-objects`, writes
`.fluent/wrangler.production.jsonc` (git-ignored), applies migrations, builds, deploys the Worker named
`fluent`, stores three generated secrets (`OTP_PEPPER`, `SESSION_PEPPER`, `PUBLISH_TOKEN`; a copy of the
publish token is kept in `.fluent/publish-token`), allowlists the owner and publishes the first release.

The address is `https://fluent.<your-subdomain>.workers.dev`, with the admin at `/admin`.

Without a sending domain, sign-in runs in admin-relay mode (decision 0008): request a code on the phone, then
read it in `/admin` > People. Your own first sign-in works the same way from a second tab.

## Inviting learners

`/admin` > People > Invite. The person opens the address on their phone, signs in, then uses Share > Add to
Home Screen (iOS Safari) or Install app (Android Chrome). From then on Fluent opens offline.

## Routine release

```bash
npm run check && npm test
npm run deploy -- --note "what changed"
```

`deploy` builds, applies new migrations, deploys the Worker, then publishes the learner release (objects first,
HTML pointer last) and verifies the live generation. Phones adopt it at their next launch.

## Rollback

`/admin` > Releases > Republish on a known-good generation. It becomes a new, higher generation with the old
content; installed apps never move backwards and adopt it at their next launch. Worker code rollback:
`npx wrangler rollback --config .fluent/wrangler.production.jsonc`.

## Own domain and email codes

1. Buy the domain in Cloudflare Registrar (Domain Registration > Register Domains). It lands in the same account.
2. `npm run setup:cloudflare -- --domain yourdomain.app` attaches it to the Worker as a custom domain.
3. For emailed codes: upgrade to Workers Paid, onboard the domain in Email Service > Email Sending, then
   `npm run setup:cloudflare -- --otp-delivery email --sender fluent@yourdomain.app`.

## Local development

```bash
npm install
npm run dev -- --owner you@example.com     # http://127.0.0.1:8787 and /admin; codes print in the terminal
```

## Support Fluent on Ko-fi

1. In `apps/learner/src/lib/support.ts`, set `kofi` to your Ko-fi page name (and `pixKey` if you want Pix too),
   then `npm run deploy`. The line at the bottom of Settings appears once one of them is set (decision 0013).
2. On Ko-fi, open More › API › Webhooks, set the webhook URL to `https://<your address>/api/v1/webhooks/ko-fi`,
   open Advanced and copy the verification token.
3. `npm run setup:cloudflare -- --kofi-token <token>`. Tips then appear in `/admin` › Overview.

## Usage statistics

Admin › Usage shows the last 7, 30 or 90 days; Export JSON downloads the raw daily summaries. Phones upload
about once a day, so a new install shows up after its first launch with a connection (decision 0011).

## Tests

The full list is in [architecture](../architecture/README.md#checks). Browser checks need
`npx playwright install chromium` once and a running `npm run dev`, with `WRANGLER_LOG` pointing at its output
(for example `npm run dev 2>&1 | tee .fluent/dev.log`). The updates check also needs `FLUENT_PUBLISH_TOKEN`
from `worker/.dev.vars`. `npm run test:audio` needs at least one published clip.

## What only a phone can prove

Install, offline relaunch and update on a real iPhone and Android phone; VoiceOver and TalkBack; the feel of
swipes, the edge swipe back and haptics; storage persistence. These are open in decision 0010. Once learners use
the app, Admin › Usage reports launch time and frames on time from their phones.
