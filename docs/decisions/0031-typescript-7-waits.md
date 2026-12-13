# 0031 TypeScript 7 waits for svelte-check

**Status.** Accepted. Revisit when svelte-check supports TypeScript 7.1 or later.

**Context.** Dependabot proposed TypeScript 7.0.2 (pull request #1). CI fails: `svelte-check` supports TypeScript 5
and 6, and TypeScript 7 only from 7.1.

**Decision.** Stay on TypeScript 6. Close the Dependabot pull request without merging. Dependabot opens a new one
for the next release.

**Consequences.** No change to the code. When a TypeScript 7.1 or later update arrives, it is merged only if CI is
green, like any change ([0016](0016-repository-ci-and-no-regressions.md)).
