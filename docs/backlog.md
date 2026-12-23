# Backlog

What is still to do, in order. Finished work leaves this list: its [decision record](decisions/README.md) says what was
built and why. Numbers are never reused, because older records name them. Keep the issue and the branch with an item
that has started. The [architecture diagrams](architecture/system-diagrams.md) separate the code on main from future
changes.

## Before the public launch

| # | Item | Notes |
| --- | --- | --- |
| 1 | Production on Cloudflare | Check the actual billing, provider limits, mail delivery, hostnames and protections on each site. Use the [release guide](operations/deploy.md). |
| 1a | Cost guard before Workers Paid | A US$ 10 Workers spending limit and an R2 meter in the Worker that stops audio before the free allowance ends ([0019](decisions/0019-cost-ceiling.md)) |
| 2 | Recorded audio | English Study coverage is complete in the [manifests](audio/audio-pipeline-spec.md#recordings-in-the-repository-manifests). Finish 760 meanings each in Portuguese and Spanish, and French meanings and prompts. A second voice remains an option. |
| 3 | Privacy notice and account deletion | The Worker serves `/privacy`. Review retention wording in four languages and learner-initiated deletion. Blocking an account preserves its data. |
| 4 | Remaining data cleanup | Declined suggestions after one year and the admin log after two years. Keep payments. The other records already leave on their own ([0236](decisions/0236-daily-cleanup.md)). |
| 4a | Finish the move of daily statistics ([0570](decisions/0570-usage-in-the-learners-store.md)) | 31 days after both sites run migration 0022: a migration drops `usage_days`, `usage_totals`, `usage_returns`, `usage_moves` and their triggers and views, and `usage-move.ts`, its limit of pages, the `usage_days` line of the cleanup and of Admin › Health go with it. |
| 5 | A daily summary for the owner | Problems already reach the owner at once ([0242](decisions/0242-owner-alerts.md)). A summary of an ordinary day does not exist. |
| 7 | Real-phone pass | iPhone and Android, VoiceOver and TalkBack, before each public release ([0010](decisions/0010-parked-items.md)) |
| 9b | Prove the owner alerts | Confirm that they arrive on the phone and in Telegram, and that the independent [watcher](operations/deploy.md#owner-alerts-0242) runs, before relying on them. |
| 9e | Prove the Admin totals | On each site, check its own dataset, the read credentials and the fallback ([Admin totals](operations/scale.md#154-admin-totals-step-b)). |
| 17 | Checks GitHub enforces | On 23 December 2026 `main` had no protection on GitHub: nothing there stops a merge with a red check, a direct push or a rewritten history. The owner decides which rules to switch on. |

## Next

| # | Item | Notes |
| --- | --- | --- |
| 9 | Server metrics per route | Requests, status, time and D1 time of each API route ([0017](decisions/0017-metrics-and-alerts.md), steps 2 and 4) |
| 9a | A history of actions with a report | Compare the proposal in [scale](operations/scale.md) section 11 with the report form and the tap record that exist (0150, 0523). Protect cards, notes and personal text. |
| 10 | Visual regression tests | Each screen compared in CI with an approved image, Day and Night |
| 11 | Type-aware linting | ESLint with typescript-eslint, starting with unawaited promises |
| 12 | Shorter Admin sessions | Sessions of 7 days for administrators, now that they have passkeys ([0535](decisions/0535-passkeys-for-the-admin.md)), need a decision. |
| 13 | Learner polish | Reverse cards, Undo after deleting a personal expression, and a contact line |
| 13e | Smaller learner scripts | Review the [current compressed budgets](../tools/quality/budgets.json) and measure further reductions without delaying the first card. Listen already loads separately. |

## When there are thousands of learners

| # | Item | Notes |
| --- | --- | --- |
| 14 | Staged rollout | [0018](decisions/0018-staged-rollout.md): a candidate release for 5% of installs, promoted after at least 2 weeks with no problem |
| 15 | Launch rehearsal | Ten times the expected peak, [on staging](operations/scale.md#147-proving-it-on-staging-before-a-launch). It needs its own approval. The [local replay](operations/load-test.md) already exists (0244). |
| 18 | Scale changes | Use [local replay results](quality/load-tests/10k.md), current action budgets and site measurements. The earlier D1-only forecasts predate account stores and Admin totals. |

Parked on purpose: [0010](decisions/0010-parked-items.md).
