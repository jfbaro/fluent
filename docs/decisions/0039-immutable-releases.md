# 0039 Releases are immutable and switch at launch

**Status.** Accepted. Recorded on 13 December 2026; the details are in the
[cache, offline and release specification](../architecture/cache-offline-release-spec.md).

**Context.** An update must never leave a phone half updated or unable to start offline.

**Decision.**

- Every published file is named by its SHA-256 digest and never overwritten. The learner HTML is the only pointer
  that changes.
- A new release becomes active only after every file it needs is downloaded and verified, and only at the next
  launch.
- A release that fails to start twice rolls back by itself to the previous one.
- Nothing waits on the network before the first card.

**Consequences.** Updates download only changed files. Publishing a fix means publishing a new release; old
releases stay available for rollback.
