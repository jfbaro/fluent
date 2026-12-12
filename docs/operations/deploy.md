# Deploy and operate

## Requirements

- macOS with Node 22 or newer (`node -v`), npm, Python 3.9+ and `ffmpeg` (audio only).
- A Cloudflare account. Workers Free, D1 and R2 are enough for an invitation-only audience.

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

## Tests

| Command | What it proves |
| --- | --- |
| `npm run check` | Svelte, TypeScript (app, admin, Worker, service worker) with zero warnings |
| `npm test` | Scheduler, plan, progress, manifest validation, CSV and content build |
| `npm run test:journey` | Sign-in, four swipes, Undo, hide confirmation, keyboard, Library, add expression, offline cold launch, Day and Night screenshots |
| `npm run test:updates` | Background staging, only changed code downloaded, page stays pinned, next launch adopts, rollback |
| `npm run test:audio` | Clip prefetch, offline byte ranges, offline playback (needs at least one published clip) |

Browser tests need `npx playwright install chromium` once and a running `npm run dev`. Set
`WRANGLER_LOG` to a file that captures the dev output (for example `npm run dev 2>&1 | tee .fluent/dev.log`).

## What only a phone can prove

Install, offline relaunch and update on a real iPhone and Android phone; VoiceOver and TalkBack; frame pacing
on 60 Hz and 120 Hz screens; storage persistence. These are listed as open in decision 0010.
