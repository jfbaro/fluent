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
- Two places stay free for the card on screen, and nothing on the phone is asked for twice: every row of
  `docs/quality/optimisations.md` keeps its check (decision 0580).
- After changes run `npm test` (`tools/quality/service-worker.test.mjs` drives the whole worker) and the browser tests
  in data.spec.ts and updates.spec.ts, which carry the offline and update guarantees. A pull request that touches these
  paths runs the journeys of its areas and updates every old generation (decision 0511).
