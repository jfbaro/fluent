# 0034 Svelte, TypeScript and Cloudflare

**Status.** Accepted. Recorded on 13 December 2026; the choice predates the decision records.

**Context.** The app must start fast on mid-range phones, work offline and run on a free host.

**Decision.**

- **Apps**: Svelte 5 and TypeScript, built with Vite. No other UI framework.
- **Phone storage**: IndexedDB for study data, Cache Storage for release files, a service worker at `/sw.js`.
- **Server**: one Cloudflare Worker in TypeScript, with D1 (SQLite) for accounts and R2 for published files
  ([0001](0001-one-worker-at-one-address.md)).
- **Shared code**: `packages/shared` holds contracts and design tokens used by both apps and the Worker.

**Consequences.** Small bundles (the entry stays within 150 KB gzip) and one language end to end. Everything server
side must fit the Workers runtime: no Node-only libraries.
