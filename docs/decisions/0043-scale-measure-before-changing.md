# 0043 Scale: measure now, change when a trigger is reached

**Status.** Accepted, 13 December 2026.

**Context.** The owner asked how many learners the free-tier architecture holds, and what limits it first. The owner
expects at most a few dozen learners in the first year, and asked for an assessment only, with no change to the app
for scale. The numbers are in [operations/scale.md](../operations/scale.md): at 4 launches a day, the free daily
request limit allows about 7,500 learners, usage statistics fill the free 500 MB database in a year at about 700,
and Admin › Usage passes the 10 ms CPU limit at about 15.

**Decision.**

- Nothing in the app changes for scale now.
- [operations/scale.md](../operations/scale.md) keeps the measured cost of one learner, every limit, and a list of
  changes, each with the trigger that starts it (section 6).
- When a trigger is reached, that change gets its own decision record and pull request. The ones expected first:
  Admin › Usage summed in D1 instead of row by row in the Worker; fewer objects per `publish/missing` call before
  recorded audio is published; immutable files served as static assets before recorded audio reaches learners.
- The owner checks four numbers in the Cloudflare dashboard about once a month: Workers requests per day, D1
  database size, D1 rows written per day, and the reminders cron's CPU time.

**Consequences.** No work and no risk now. Admin › Usage may fail with error 1102 within the first year, and
recorded audio cannot ship to many learners on the free plan without the static-assets change. The assessment must
be measured again when the app changes how often it calls the Worker.
