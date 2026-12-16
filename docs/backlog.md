# Backlog

What is planned, in order. Decisions say how; this list says what comes next. When an item starts, it gets a
GitHub issue and a branch; when a choice inside it changes direction, it gets a decision record.

## Before the public launch

| # | Item | Notes |
| --- | --- | --- |
| 0 | Safari journeys green in CI | Done: the journeys run in WebKit, green since 13 December 2026 (#28, #30): the smoke journeys on every pull request, every journey on `main` and before a release (0061); the few that need real touch input or are about Android run in Chrome only ([0016](decisions/0016-repository-ci-and-no-regressions.md)) |
| 1 | Production on Cloudflare | Owner: R2 on, a US$ 1 budget alert, the Turnstile widget, the WAF rule ([deploy](operations/deploy.md)); later Workers Paid and a sending domain |
| 1a | Cost guard before Workers Paid | A US$ 10 Workers spending limit and an R2 meter in the Worker that stops audio before the free allowance ends ([0019](decisions/0019-cost-ceiling.md)) |
| 2 | Recorded audio | Record English, Portuguese and Spanish with the chosen voice, check, master, `npm run deploy`; French from 1 January 2027; later, a similar female voice as a learner's choice ([0046](decisions/0046-recorded-voice.md)) |
| 3 | Privacy notice and account deletion | What is kept and for how long (item 4), deletion from Settings, LGPD wording in four languages |
| 4 | Nightly data cleanup | Sessions 30 days after they end, rate-limit counters 3 days, unused codes 1 day, sign-in activity 90 days, usage statistics 13 months, declined suggestions 1 year, admin log 2 years; payments kept |
| 5 | Alerts and a daily summary | [0017](decisions/0017-metrics-and-alerts.md) step 1 |
| 6 | Install prompt, per platform | Done: [0024](decisions/0024-home-screen-and-reminders.md) |
| 7 | Real-phone pass | iPhone and Android, VoiceOver and TalkBack, before each public release ([0010](decisions/0010-parked-items.md)) |

## Next

| # | Item | Notes |
| --- | --- | --- |
| 8 | Reminders by Web Push | Done: [0024](decisions/0024-home-screen-and-reminders.md) |
| 9 | Server metrics and release health | Release health done: Admin › Health ([0116](decisions/0116-faults-reach-admin-health.md)). Server metrics per route and capacity are next ([0017](decisions/0017-metrics-and-alerts.md) steps 2 and 4) |
| 9a | Report an issue with details | Proposal in [scale](operations/scale.md) section 11, asked by the owner on 16 December 2026: on Report an issue, send waiting statistics at once and a report of the last 5 minutes (screens, controls, faults with stacks, the phone) under a short id that goes into the GitHub form; no rating, note or screenshot. Also a cheap heat map: `screen.*` and `tap.*` counters in the daily row |
| 9b | Alerts by push and Telegram | Owner's choice on 16 December 2026 ([0155](decisions/0155-alerts-reach-the-owner-off-email.md)): one `notify()` to Web Push on the owner's iPhone and a Telegram bot, at most once an hour per kind, and an outside check from GitHub Actions; [scale](operations/scale.md) section 14.6 |
| 9c | Ready for a traffic spike | Rule [0154](decisions/0154-a-spike-never-slows-a-normal-day.md): High load mode, emails paced at 8 a second with a queue and Resend's batch call, a pace for new accounts, Workers Cache and the clip pass, then a staging load test; [scale](operations/scale.md) sections 14.2 to 14.9 |
| 9d | Progress in a store per learner | Proposal in [scale](operations/scale.md) section 15: move `progress_batches` and sign-in sessions into a SQLite Durable Object per account before the public launch, with the checkpoint of 9.7a; phones refill it through the reset path of [0114](decisions/0114-progress-is-kept-in-the-learners-account.md). The owner's choice |
| 10 | Visual regression tests | Each screen compared in CI with an approved image, Day and Night |
| 11 | Type-aware linting | ESLint with typescript-eslint, starting with unawaited promises |
| 12 | Admin passkey | Face ID or Touch ID for the admin, email code as backup, admin sessions of 7 days |
| 13 | Learner polish | First-run choices, reverse cards, end-of-session summary, system text size, audio autoplay and replay, iPhone launch screen, Undo after deleting a personal expression, a contact line |
| 13a | Missed it rates from the front | Done: [0096](decisions/0096-missed-it-rates-from-the-front.md) (#93), asked by the owner on 14 December 2026. Missed it rates from the front by swipe, button or key 1, as Knew it and Mastered do; a tap still turns the card first for a learner who wants the meaning |
| 13b | Hide card reads like the other gestures | Done: [0095](decisions/0095-hide-card-reads-like-the-other-gestures.md) (#87, R99), asked by the owner on 14 December 2026. Hide card has its down arrow on its button, on the label of a drag down and on "Card hidden", the type of Mastered, and sits under it in every language |
| 13c | Today's answers in place of the count | Done: [0111](decisions/0111-a-counter-for-each-gesture.md), asked by the owner on 14 December 2026. The top of Study shows the plan as a ring that turns into a check when the plan is done, then today's answers by gesture under each swipe's arrow: Missed it, Mastered, Knew it and Hidden. What a swipe did flies into its count, unless Reduce Motion or Show what each swipe did is off |
| 13d | Study goes on, reminders only when asked | Done: [0110](decisions/0110-new-cards-go-on-while-the-next-days-have-room.md) and [0112](decisions/0112-reminders-only-when-asked.md), asked by the owner on 14 December 2026. As in Anki, New cards per day stays the day's plan; after it, Keep going brings rounds of 10 new cards on their own while none of the next 7 days would pass 100 reviews. Reminders come only when asked: Off by default, After a day without studying, or Every week |
| 14 | Smaller learner scripts | On 13 December 2026 the learner scripts reached their budget (130 KB gzipped, launch 115 KB) after Listen, two grades, sharing and the text-fitting work; the budgets went to 136 and 118 KB in PR 41. Load Listen's player in its own chunk and look for other code the first card does not need, then lower the budgets again |

## When there are thousands of learners

| # | Item | Notes |
| --- | --- | --- |
| 14 | Staged rollout | [0018](decisions/0018-staged-rollout.md): a candidate release for 5% of installs, promoted after at least 2 weeks with no problem |
| 15 | Load test | Sign-in, usage uploads and update checks at ten times the expected peak, on a staging copy |
| 16 | Staging environment | A second Worker, D1 and R2 for release rehearsals |
| 17 | Checks GitHub enforces | Free since the repository is public ([0054](decisions/0054-the-repository-is-public.md)): a ruleset on `main` that requires the CI checks and refuses force pushes; a setting only the owner can turn on |
| 18 | Scale changes | Each starts at its trigger in [scale](operations/scale.md) section 6 ([0043](decisions/0043-scale-measure-before-changing.md)); Admin › Usage is the first, at about 15 daily learners |

Parked on purpose: [0010](decisions/0010-parked-items.md).
