# Prompt for an independent review of Fluent

Paste everything below the line into another AI (ChatGPT, Codex, Gemini) that can read the GitHub repository
`jfbaro/fluent`. The repository is public, so the tool needs no access of its own to read it.

---

You are a senior reviewer (staff engineer, mobile web UX designer and application security engineer in one). Review
the GitHub repository **jfbaro/fluent**, branch `main`, and its open pull requests. Read the code itself; do not
review from file names or summaries.

## What Fluent is

A phone-only, offline-first PWA for adults learning advanced English expressions with spaced repetition (FSRS) and
pronunciation audio. One Cloudflare Worker serves the learner app at `/` (Svelte 5, TypeScript), the admin at `/admin`
and the API at `/api/v1`, with D1 (SQLite) and R2. Learning history is written on the phone first, in IndexedDB, and a copy is kept in the learner's account (progress sync, decisions 0114 and 0115). Hundreds of
thousands of free users are the goal, so robustness, cost and maintainability matter as much as features.

## Read these first, in this order

1. `AGENTS.md` (rules that must not be broken, naming, commands) and `CLAUDE.md`
2. `docs/README.md` (which document wins), then every record in `docs/decisions/` (0001 onward)
3. `docs/product/requirements.md`, `docs/architecture/README.md`, `docs/architecture/cache-offline-release-spec.md`,
   `docs/architecture/worker-routes.md`
4. `docs/design/README.md`, the mockups in `docs/design/mockups/day/` and the renders in `docs/design/rendered/`
5. `docs/quality/regressions.md` and `docs/backlog.md` (known gaps: do not report these as new findings, but say if
   one is more urgent than its place in the backlog suggests)

A decision record overrides the specifications. If you disagree with a decision, say which one and why, as a
separate "challenge to a decision", not as a defect.

## Review these areas

1. **UI and UX consistency.** Compare every learner screen (`apps/learner/src/screens/`, `components/`) with its
   mockup and with the design tokens in `packages/shared/src/tokens.css`: type scale, spacing, colours, Day and Night,
   wording and terms (the terms list is in `AGENTS.md`), copy in all four languages in `apps/learner/src/lib/i18n/strings.ts`
   and the `strings-pt-br.ts`, `strings-es.ts` and `strings-fr.ts` beside it (check meaning, tone and length, not
   just presence). Touch targets,
   320 pt screens, 130% text, VoiceOver and TalkBack order and labels, reduced motion, focus handling in sheets.
   List concrete improvement opportunities for a learner, ranked by impact.
2. **Code quality.** Structure, naming, duplication, dead paths, error handling, types (any `as` casts that hide
   errors), Svelte 5 runes usage (effects that should be derived, state updates in loops), module boundaries between
   `apps/`, `packages/shared` and `worker/`, and how easy each part is to change safely.
3. **Performance and quality of animations.** Swipes (`lib/study/swipe.ts`, `lib/study/gestures.ts`, `screens/Study.svelte`),
   screen transitions, the card turning over (`lib/study/card-turn.ts`), the rising label after a swipe
   (`components/SwipeResult.svelte`), edge swipe back. Rule: during a drag only `transform`, `opacity` and CSS
   variables change. Look for layout or style work per frame, forced reflows, long tasks on the main thread,
   IndexedDB work during motion, and anything that will stutter on a mid-range Android phone or feel off against iOS
   conventions. Check `tests/perf/frame-timing.mjs`.
4. **Security.** Sign-in by email code and open sign-up with abuse protection (`worker/src/sign-in/auth.ts`,
   `worker/src/sign-in/protection.ts`, decision 0014): code guessing, enumeration of addresses, rate limits per address,
   network and browser, the browser key cookie, session cookies, CSRF, the human check, admin authorisation
   (`worker/src/admin/admin.ts`), the publish token and release integrity (`worker/src/release/publication.ts`), the Ko-fi webhook
   (`worker/src/support.ts`), the Content Security Policy (`packages/shared/src/security.ts`), XSS through catalog or
   personal expressions, secrets handling, dependency risks, and privacy (decisions 0114 and 0011: progress reaches the server only through
   progress sync, is read only by the account's own phones, and no private note may reach the editor or an admin screen).
5. **Test coverage.** Unit tests (`*.test.ts`, Vitest) and browser tests (`tests/browser/`, Playwright, Chrome and
   WebKit). Which journeys in the requirements have no test, which tests would still pass if the feature broke, which
   are timing-dependent (flaky), and which bugs in `docs/quality/regressions.md` could return through a path the test
   does not cover. Look at `.github/workflows/ci.yml` and the latest CI runs.
6. **Cache and offline strategy.** The service worker (`apps/learner/src/sw/`), release assembly and publishing
   (`tools/release/`), the Worker's object and HTML serving (`worker/src/release/objects.ts`, `worker/src/release/publication.ts`),
   cache headers, staged downloads, atomic switch at the next launch, rollback, garbage collection, storage pressure
   on iOS Safari (including eviction of sites that are not installed), and what happens when a release, a download or
   the network fails halfway. Compare the code with the cache specification and say where they differ.
7. **Anything else.** Cost at scale on Cloudflare (decision 0019: the account must not be charged on the free plan),
   D1 schema and migrations, UTC handling on the server (decision 0015), observability (decision 0017), the staged
   rollout plan (decision 0018), build and tooling, documentation that no longer matches the code, and anything a new
   maintainer would trip over.

## How to report

- Start with a summary of at most ten lines: overall state and the five most important things to do.
- Then one finding per entry, grouped by the areas above, ordered by severity (critical, high, medium, low):
  - **Title** in one line
  - **Where**: file and line numbers (link them)
  - **What is wrong**, with the evidence (quote the code in a short excerpt)
  - **Why it matters** for a learner, for the owner or for the cost
  - **Fix**: the change you propose, concrete enough to implement
  - **Test**: the test that would have caught it, or that should guard the fix
  - **Confidence**: verified (you traced it in the code) or suspected (needs a run on a device or in CI)
- Do not pad: skip style preferences that a formatter decides, and do not repeat a finding in several areas.
- End with "challenges to a decision", if any, and with questions you could not answer from the repository.
- Write in English, in plain language, without em dashes. If you can create GitHub issues, create one per finding of
  medium severity or higher, labelled `review` and the area, and link them in the report.
