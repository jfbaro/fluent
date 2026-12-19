---
paths:
  - "apps/learner/src/sw/**"
  - "packages/shared/src/release.ts"
  - "worker/src/release/publication.ts"
  - "worker/src/release/objects.ts"
  - "tools/release/**"
---

# Release and offline rules

- Follow `docs/architecture/cache-offline-release-spec.md` as amended by `docs/decisions/0001` and `0004`.
- Navigation must answer from the committed HTML snapshot with no network race. Never add a network wait.
- Store bytes only after their SHA-256 matches the manifest. Never cache a 206, a redirect or an error as an asset.
- Commit a new snapshot only at a navigation and only when every required object is verified.
- Garbage collection is by reachability from active, previous, candidate and pinned releases. Never by age.
- Never overwrite an R2 object; a change gets a new digest and a new key. The HTML generation only increases.
- After changes run `npm test` and the browser tests in data.spec.ts and updates.spec.ts (they carry the offline and update guarantees). A pull request that touches these paths runs every journey in CI (`.github/workflows/journeys.yml`, decision 0061).
