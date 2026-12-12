# Instructions for coding agents (Codex and others)

Fluent is a phone-only, native-feeling PWA for learning advanced English expressions with spaced
repetition and pronunciation audio, plus an online-only admin at `/admin`, all served by one Cloudflare Worker.

## Read first

1. `docs/README.md` for which document wins when they disagree.
2. `docs/decisions/` for choices that override the specifications.
3. `docs/design/mockups/` (Day) and `docs/design/rendered/night/`: the UI must match these.
4. `docs/architecture/README.md` for how the code maps to the Cache spec.

## Layout

```
apps/learner     learner PWA (Svelte 5, TypeScript); src/sw is the service worker at /sw.js
apps/admin       admin PWA under /admin
worker           Cloudflare Worker and D1 migrations
packages/shared  contracts and design tokens shared by all of the above
content          catalog CSV and the audio manifest
tools            catalog build, release assembly and publishing, audio generation
tests/e2e        browser journeys (Playwright) against a local Worker
docs             specifications, decisions, design, operations
TRASH            git-ignored; old material kept locally, never read or modify it
```

## Commands

```bash
npm install
npm run dev -- --owner you@example.com   # local Worker with D1 and R2 on http://127.0.0.1:8787
npm run check                            # must report 0 errors and 0 warnings
npm test                                 # unit tests
npm run test:journey                     # full learner journey, offline relaunch, Day and Night renders
npm run test:updates                     # partial update, pinning, rollback
npm run deploy -- --note "..."           # production (after npm run setup:cloudflare)
```

## Rules that must not be broken

- The installed learner opens and studies with no network. Never put a network request, authentication
  check or update check before the first card renders.
- Learning history never leaves the device (decision 0002). No endpoint may accept ratings, memory states,
  progress or private notes.
- Published objects are immutable and content-addressed. Never overwrite bytes under an existing key; a
  change gets a new digest and a new URL. The learner HTML is the only mutable pointer.
- A new release becomes active only after every required object is verified, and only at a navigation.
- Card IDs in `content/catalog/` never change.
- Swipe motion writes only `transform`, `opacity` and CSS variables during a drag. No layout work per frame.
- Every swipe has an equivalent in the Review sheet and on the keyboard; Undo always works.
- User-facing copy lives in `apps/learner/src/lib/strings.ts` in English, Brazilian Portuguese, Spanish and
  French. Keep terms consistent across screens.
- Write copy and documentation in plain language. Do not use em dashes.

## Before you finish a change

Run `npm run check` and `npm test`. For UI or service-worker changes also run the browser journeys and
compare `docs/design/rendered/` against the mockups.
