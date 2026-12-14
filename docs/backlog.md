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
| 10 | Visual regression tests | Each screen compared in CI with an approved image, Day and Night |
| 11 | Type-aware linting | ESLint with typescript-eslint, starting with unawaited promises |
| 12 | Admin passkey | Face ID or Touch ID for the admin, email code as backup, admin sessions of 7 days |
| 13 | Learner polish | First-run choices, reverse cards, end-of-session summary, system text size, audio autoplay and replay, iPhone launch screen, Undo after deleting a personal expression, a contact line |
| 13a | Missed it rates from the front | Done: [0096](decisions/0096-missed-it-rates-from-the-front.md) (#93), asked by the owner on 14 December 2026. Missed it rates from the front by swipe, button or key 1, as Knew it and Know it by heart do; a tap still turns the card first for a learner who wants the meaning |
| 13b | Hide card reads like the other gestures | Done: [0095](decisions/0095-hide-card-reads-like-the-other-gestures.md) (#87, R99), asked by the owner on 14 December 2026. Hide card has its down arrow on its button, on the label of a drag down and on "Card hidden", the type of Know it by heart, and sits under it in every language |
| 13c | Today's answers in place of the count | Asked by the owner on 14 December 2026. Today the top of Study shows answered of planned ("6 / 20"), a ring, and a circling arrow with the missed cards still to come back ([0070](decisions/0070-a-round-then-the-missed-cards.md)), which says little to the learner. Proposal: three numbers, today's answers by rating, each with its swipe's arrow from the learner's swipe layout and in its rating's colour (`--act-missed`, `--act-knew`), for example ← 4, → 7, ↑ 2. The day is the phone's own: local midnight, the same `dayKey` the daily plan and the review log use, so the numbers start at 0 with each new study day. They come from today's reviews in the review log, which Study already reads, so they work offline and nothing reaches the server ([0002](decisions/0002-learning-history-stays-on-the-device.md)). There is no sync ([0038](decisions/0038-backup-file-not-sync.md)): each phone counts its own answers, and restoring a backup brings the day's answers with it. Assumptions to confirm: every answer counts once in its rating (a card missed twice counts twice), Undo takes its answer back, a hide is not counted, the ring stays without numbers to show how far through today's plan the learner is, and a screen reader hears it all in words ("Today: 4 missed, 7 knew, 2 known by heart, 13 of 20 answered"). Needs an approved mockup first ([0003](decisions/0003-mockups-are-the-visual-authority.md)); amends the count of 0070 and Study item 1 in the requirements |
| 13d | Study goes on, reminders only when asked | Asked by the owner on 14 December 2026. Today the plan is the due reviews plus New cards per day (5, 10 or 20 in Your way; 0 to 30 in Settings), then All done stops the session; Learn 10 more adds a round only when pressed ([0057](decisions/0057-studying-never-stops-to-wait.md)), and All done offers weekly reminders once per phone ([0024](decisions/0024-home-screen-and-reminders.md)). Proposal: no daily number to set. Due reviews come first, as now; then new cards at the learner's level ([0082](decisions/0082-new-cards-at-the-learners-level.md)) keep coming in rounds of 10, on their own, for as long as the learner studies; missed cards still come back spaced ([0070](decisions/0070-a-round-then-the-missed-cards.md)). One guard keeps tomorrow light: new cards stop only when the reviews due tomorrow, counting the ones today's new cards add, reach the daily cap of 100 (`dailyCap` in `SCHEDULER_DEFAULTS`); then a short line says so and reviews still come. All done shows only when nothing is due and no new card is left. Reminders come only when the learner asks: nothing is offered on All done; Settings › Reminders has Off (the default), After a day without study and Every week. After a day without study: each time Study is used, the phone moves its reminder to 24 hours after that session, so a learner who studies never gets one; the server keeps only that time, as it keeps the next reminder time now, never ratings ([0002](decisions/0002-learning-history-stays-on-the-device.md)). Study done offline moves it once the phone is back online, so a reminder can still come after a day studied offline. Assumptions to confirm: the first round is 10 new cards; a learner who wants reviews only gets an Only reviews switch in Advanced; Every day and Every month go; the backup reminder and the share invitation that wait for All done ([0089](decisions/0089-a-backup-reminder-on-all-done.md), [0044](decisions/0044-share-fluent.md)) show when the first round of the day ends instead; with no fixed plan, the ring of item 13c fills with today's due reviews. Changes 0057 (Learn more, the daily limit), 0070 (when All done shows), 0024 (when reminders are offered, their choices and schedule), 0079 (Your way's new cards a day), [0065](decisions/0065-progress-shows-the-learner-their-own-use.md) and [0023](decisions/0023-learner-profile-on-the-phone.md) (the new-cards suggestion goes), and 0089 and 0044 (where their offers show); it needs a decision record and mockups when it starts |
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
