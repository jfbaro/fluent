# 0018 Staged rollout of new releases

**Decision.** Once Fluent has thousands of learners, a new learner release goes first to a small share of
installs. Everyone else gets it only after it has run for some weeks with no problem. Until then every release goes
to everyone, as today ([0004](0004-lookahead-and-update-discovery.md)).

**When to build it.** Before the first release after weekly active installs pass 1,000 (Admin › Usage). It needs
health per release from [0017](0017-metrics-and-alerts.md) first.

**How it works.**

- **Two channels.** The Worker keeps two release pointers, *stable* and *candidate*, each with its own publication
  generation, and a candidate share in percent. Publishing makes a release the candidate; it does not touch stable.
- **Who gets the candidate.** Each install already has a random install ID (from the usage statistics). Its bucket
  is a hash of that ID from 0 to 99, fixed for the life of the install. The service worker sends the bucket with its
  background update check; the Worker answers with the candidate's HTML when the bucket is below the share, and
  stable's otherwise. The edge cache keys the HTML by channel, not by bucket, so there are only two cached copies.
  A first visit, before any install ID exists, always gets stable.
- **Same safety as today.** Installs adopt the candidate with the same staged download, verification, switch at
  the next launch and automatic rollback after two failed starts. Learning history never moves.
- **Promotion.** Admin › Releases shows the candidate beside stable: installs on each, errors per 1,000 sessions,
  launches that rolled back, launch time and frame pacing. When the candidate has run long enough with numbers at
  least as good as stable's, the owner promotes it: stable takes the candidate's release as a new generation and
  every install moves to it through the normal update.
- **Halt.** If the candidate crosses an alert limit, its share drops to 0 by itself and the owner gets an email.
  Installs that already have it move back to stable through a new generation, as a server rollback does today.

**Defaults** (assumptions to confirm):

| Setting | Default |
| --- | --- |
| Candidate share | 5% of installs |
| Time on the candidate before promotion | At least 2 weeks |
| Installs on the candidate before promotion | At least 200 that opened it 3 times or more |
| Automatic halt | Any alert limit in 0017, for installs on the candidate |

**What this asks of every change from then on.**

- The Worker and D1 serve two app releases at once for weeks. API and schema changes are additive (expand, then
  contract after the old release is gone), which the cache and release specification already requires for rollback.
- The phone's local database changes must open under both releases.
- The Worker itself has one version at a time. When a Worker change is risky, Cloudflare's gradual deployments can
  send a share of requests to the new Worker version; it splits requests, not learners, so it is for Worker code
  that is compatible with both app releases.
