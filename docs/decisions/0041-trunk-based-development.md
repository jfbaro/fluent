# 0041 Trunk-based development

**Current scope.** Use [0198](0198-light-and-full.md) for Light between batches and [0207](0207-full-before-publish.md) for the manual Full release gate.
A push to main runs the security workflow. It does not dispatch Full.

**Status.** Accepted, amended by [0054](0054-the-repository-is-public.md) and
[0061](0061-quick-pull-requests-full-tests-before-a-release.md) (the release, not each pull request, waits for every
journey). Adds to
[0016](0016-repository-ci-and-no-regressions.md) and [0032](0032-how-pull-requests-land.md).

**Context.** One developer works with several AI agents on the same code at the same time. Long branches drift from
`main`, clash on the same files and on numbers, and are green only against an older `main`.

**Decision.** `main` is the trunk.

- A branch holds one small change and lives for hours, not days. There are no long-lived feature branches.
- It merges as soon as its checks are green on its latest commit. Main is brought into the branch often, and always
  before merging if it has moved.
- Work that is not ready for learners still merges, behind a flag that is off in production: a named constant next
  to the code it guards. The flag and the code behind it are removed when the work ships or is dropped.
- The pull request and its CI run stay. They are the only place the Safari journeys run, so they are the gate.

**Not adopted.** GitHub auto-merge: on a private repository it needs a paid plan, like required checks
([0016](0016-repository-ci-and-no-regressions.md)), and Fluent stays on free tiers.
Green pull requests are merged by hand or by an agent asked to merge them.

**Consequences.** Smaller pull requests and fewer conflicts. Some unfinished code ships switched off, so every flag
must have an owner and be removed once its work ships.
