# Backlog

What is planned, in order. Decisions say how; this list says what comes next. When an item starts, it gets a
GitHub issue and a branch; when a choice inside it changes direction, it gets a decision record.

## Before the public launch

| # | Item | Notes |
| --- | --- | --- |
| 0 | Safari journeys green in CI | The first WebKit run (12 December 2026) timed out in about 20 journeys that had never run in WebKit; read the traces and fix the app or the tests ([0016](decisions/0016-repository-ci-and-no-regressions.md)) |
| 1 | Production on Cloudflare | Owner: R2 on, a US$ 1 budget alert, the Turnstile widget, the WAF rule ([deploy](operations/deploy.md)); later Workers Paid and a sending domain |
| 1a | Cost guard before Workers Paid | A US$ 10 Workers spending limit and an R2 meter in the Worker that stops audio before the free allowance ends ([0019](decisions/0019-cost-ceiling.md)) |
| 2 | Recorded audio | Generate with ElevenLabs, master, `npm run deploy` uploads only new clips ([0005](decisions/0005-audio-scope-and-format.md)) |
| 3 | Privacy notice and account deletion | What is kept and for how long (item 4), deletion from Settings, LGPD wording in four languages |
| 4 | Nightly data cleanup | Sessions 30 days after they end, rate-limit counters 3 days, unused codes 1 day, sign-in activity 90 days, usage statistics 13 months, declined suggestions 1 year, admin log 2 years; payments kept |
| 5 | Alerts and a daily summary | [0017](decisions/0017-metrics-and-alerts.md) step 1 |
| 6 | Install prompt, per platform | After the first finished session; Android: one Install button with Chrome's prompt; iPhone: a sheet showing Share, then Add to Home Screen; nothing once installed; "Not now" waits two weeks, at most three times; a quiet row in Settings |
| 7 | Real-phone pass | iPhone and Android, VoiceOver and TalkBack, before each public release ([0010](decisions/0010-parked-items.md)) |

## Next

| # | Item | Notes |
| --- | --- | --- |
| 8 | Reminders by Web Push | Weekly by default; Off, Daily, Weekly, Monthly in Settings; asked after the first session; the phone sends a UTC slot ([0015](decisions/0015-server-time-is-utc.md)); amends 0002 (a push address per device, no history) |
| 9 | Server metrics and release health | [0017](decisions/0017-metrics-and-alerts.md) steps 2 to 4 |
| 10 | Visual regression tests | Each screen compared in CI with an approved image, Day and Night |
| 11 | Type-aware linting | ESLint with typescript-eslint, starting with unawaited promises |
| 12 | Admin passkey | Face ID or Touch ID for the admin, email code as backup, admin sessions of 7 days |
| 13 | Learner polish | First-run choices, reverse cards, end-of-session summary, system text size, audio autoplay and replay, iPhone launch screen, Undo after deleting a personal expression, a contact line |

## When there are thousands of learners

| # | Item | Notes |
| --- | --- | --- |
| 14 | Staged rollout | [0018](decisions/0018-staged-rollout.md): a candidate release for 5% of installs, promoted after at least 2 weeks with no problem |
| 15 | Load test | Sign-in, usage uploads and update checks at ten times the expected peak, on a staging copy |
| 16 | Staging environment | A second Worker, D1 and R2 for release rehearsals |
| 17 | GitHub Pro | Required CI checks enforced by GitHub, 3,000 runner minutes ([0016](decisions/0016-repository-ci-and-no-regressions.md)) |

Parked on purpose: [0010](decisions/0010-parked-items.md).
