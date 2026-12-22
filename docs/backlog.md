# Backlog

This list keeps completed work beside the remaining checks. The
[architecture diagrams](architecture/system-diagrams.md) separate the code
on main from future changes. Deployment and device evidence are separate.
Keep the issue and branch with each item and record any change of direction.

## Before the public launch

| # | Item | Notes |
| --- | --- | --- |
| 0 | Safari journeys green in CI | Implemented. Pull requests run smoke in both browsers. Manual Full runs every part and rehearses every listed generation ([test inventory](operations/test-coverage.md)). |
| 1 | Production on Cloudflare | Check the actual billing, provider limits, mail delivery, hostnames and protections on each site. Use the [release guide](operations/deploy.md). |
| 1a | Cost guard before Workers Paid | A US$ 10 Workers spending limit and an R2 meter in the Worker that stops audio before the free allowance ends ([0019](decisions/0019-cost-ceiling.md)) |
| 2 | Recorded audio | English Study coverage is complete in the [manifests](audio/audio-pipeline-spec.md#recordings-in-the-repository-manifests). Finish 760 meanings each in Portuguese and Spanish, and French meanings and prompts. A second voice remains an option. |
| 3 | Privacy notice and account deletion | The Worker serves `/privacy`. Review retention wording in four languages and learner-initiated deletion. Blocking an account preserves its data. |
| 4 | Remaining data cleanup | Declined suggestions after one year and the admin log after two years remain open. Keep payments. Usage, issue attempts, expired sessions and sign-in records are covered by 0236. |
| 5 | Alerts and a daily summary | Owner alerts are implemented (0242). A separate daily summary is still open. |
| 6 | Install prompt, per platform | Done: [0024](decisions/0024-home-screen-and-reminders.md) |
| 7 | Real-phone pass | iPhone and Android, VoiceOver and TalkBack, before each public release ([0010](decisions/0010-parked-items.md)) |

## Next

| # | Item | Notes |
| --- | --- | --- |
| 8 | Reminders by Web Push | Done: [0024](decisions/0024-home-screen-and-reminders.md) |
| 9 | Server metrics and release health | Release health done: Admin › Health ([0116](decisions/0116-faults-reach-admin-health.md)). Server metrics per route and capacity are next ([0017](decisions/0017-metrics-and-alerts.md) steps 2 and 4) |
| 9a | Optional issue details | Compare the proposal in [scale](operations/scale.md) section 11 with the existing tap record (0150). Protect cards, notes and personal text. |
| 9b | Owner alerts | Implemented in 0242. Confirm device and Telegram delivery and the independent [watcher](operations/deploy.md#owner-alerts-0242) before relying on them. |
| 9c | Traffic spikes | Implemented in 0238 to 0243. A separate [staging rehearsal](operations/scale.md#147-proving-it-on-staging-before-a-launch) is still proposed. |
| 9d | Progress and sessions | Implemented by 0233 to 0235. Keep the verified D1 source for 30 days from each transfer. |
| 9e | Step B | Implemented in 0237. Verify the per-site dataset, read credentials and fallback. See [Admin totals](operations/scale.md#154-admin-totals-step-b). |
| 10 | Visual regression tests | Each screen compared in CI with an approved image, Day and Night |
| 11 | Type-aware linting | ESLint with typescript-eslint, starting with unawaited promises |
| 12 | Admin passkey | Face ID or Touch ID for the admin, email code as backup, admin sessions of 7 days |
| 13 | Learner polish | First-run choices, automatic pronunciation, the iPhone launch screen and larger text support are implemented. Review reverse cards, the session summary, Undo after deleting a personal expression and a contact line. |
| 13a | Missed it rates from the front | Done: [0096](decisions/0096-missed-it-rates-from-the-front.md) (#93), asked by the owner on 14 December 2026. Missed it rates from the front by swipe, button or key 1, as Knew it and Mastered do; a tap still turns the card first for a learner who wants the meaning |
| 13b | Hide card reads like the other gestures | Implemented (0095, R99). The layout assigns Hide card to a direction. Down is the default. A scrolling face keeps the vertical actions as buttons (0176). |
| 13c | Today's answers in place of the count | Done: [0111](decisions/0111-a-counter-for-each-gesture.md), asked by the owner on 14 December 2026. The top of Study shows the plan as a ring that turns into a check when the plan is done, then today's answers by gesture under each swipe's arrow: Missed it, Mastered, Knew it and Hidden. What a swipe did flies into its count, unless Reduce Motion or Show what each swipe did is off |
| 13d | Study goes on, reminders only when asked | Implemented (0110, 0112, 0148). Learn 10 more remains available while unhidden new cards remain, including with a daily goal of zero. Review load limits automatic rounds. Reminders start off. |
| 13e | Smaller learner scripts | Review the [current compressed budgets](../tools/quality/budgets.json) and measure further reductions without delaying the first card. Listen already loads separately. |
| 13f | Brotli copies of the text files | Proposed, nothing built: [0532](decisions/0532-brotli-copies-of-text-files.md). Measured on 22 December 2026: for the three biggest text files of a pt-BR install Cloudflare sends 942,904 bytes and Brotli level 11 gives 789,798, so 153 KB (16%) less on a first install, about 5% of everything an install downloads. Wait until the page at the edge is in production ([0306](decisions/0306-learner-page-at-the-edge.md)) and the owner says go: it touches how phones verify files. |

## When there are thousands of learners

| # | Item | Notes |
| --- | --- | --- |
| 14 | Staged rollout | [0018](decisions/0018-staged-rollout.md): a candidate release for 5% of installs, promoted after at least 2 weeks with no problem |
| 15 | Load test | [Local k6 replay](operations/load-test.md) implemented in 0244. A launch rehearsal at ten times the expected peak on staging remains separate. |
| 16 | Staging environment | Implemented. Separate resources and checks are in the [release guide](operations/deploy.md#staging-decision-0063). |
| 17 | Checks GitHub enforces | Check the live main ruleset, required checks and force-push protection with the owner. The workflow files alone cannot establish enforcement. |
| 18 | Scale changes | Use [local replay results](quality/load-tests/10k.md), current action budgets and site measurements. The earlier D1-only forecasts predate account stores and Admin totals. |

Parked on purpose: [0010](decisions/0010-parked-items.md).
