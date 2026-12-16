# 0156 The architecture diagrams stay current, AS-IS and TARGET

**Status.** Accepted. Recorded on 16 December 2026; the owner asked for the diagrams and for them to be kept updated.
Adds rule 58 to the [commandments](../commandments.md) ([0040](0040-engineering-commandments.md) says a rule changes
only with a decision record).

**Context.** The architecture was described in words and tables ([architecture](../architecture/README.md)) and in
one diagram of the release flow ([cache specification](../architecture/cache-offline-release-spec.md)), but no
picture showed the whole system: the phone, the Worker, which store holds what, and the outside services. The
assessment of 16 December ([scale](../operations/scale.md) sections 13 to 15) also set a target that differs from
today (a store per learner, a paced email queue, Analytics Engine, alerts). Rule 54 already asks for current diagrams,
but it names no file, so nothing tells a pull request which picture to change.

**Decision.**

- [`docs/architecture/system-diagrams.md`](../architecture/system-diagrams.md) holds two system diagrams in Mermaid,
  which GitHub draws from text: **AS-IS** (what runs on `main`, checked against the code, with the date of the check)
  and **TARGET** (where decisions and proposals lead; pieces not built yet have a dashed border and a row naming their
  source and status), and sequence diagrams of the target's sign-in and progress save.
- Rule 58: a pull request that changes the architecture updates these diagrams in the same pull request. That means a
  new or removed store, binding, service, queue, cron job or outside party, or a change in which store a request
  reads or writes. A pull request that builds a TARGET piece moves it into AS-IS. A decision that changes direction
  changes TARGET with its record.
- The pull request template asks it as its own line, so a reviewer sees it.

**Considered.** Images drawn in a design tool: prettier, but nobody updates an image in the same pull request as the
code, and a reviewer cannot read its diff. Diagrams generated from the code: they show modules, not the stores and
services that matter here, and cannot show a target. One diagram that mixes today and the target: it hides what is
real, which is what a reader most needs to know.

**Consequences.** A few minutes more in a pull request that changes the architecture. The diagrams are text, so
their changes show in the diff and in review. The first such pull requests are the ones that build the target (the
program after the learner experience work).
