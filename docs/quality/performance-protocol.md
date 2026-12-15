# Performance investigation and evidence

Created 13 December 2026. Existing requirements and `tools/quality/budgets.json` remain authoritative.

Record baseline/candidate commit, exact device/OS/browser, installed or tab mode, refresh rate, thermal/power
state, cache and service worker state, network, dataset, review-history size, run count and method. Alternate
baseline and candidate runs under comparable conditions. Report median, p95, worst, sample count, variability,
failures and missing measurements. Link raw results. Do not claim physical validation from emulation.

| Journey | Measure |
| --- | --- |
| Installed offline cold launch and warm resume | First usable card, not splash |
| Study drag, flip, release, Undo, cancellation | Input-to-visible response, frame pacing, durable rating and next-card readiness |
| Rapid gestures and long text | Correct outcome, scroll conflict, no duplicate or lost rating |
| Library and navigation | Search response, scroll pacing, destination ready |
| Listen | First sound, decode/assembly cost, memory peak and energy |
| Offline and updates | Required network requests, changed bytes, integrity, safe activation and rollback |
| Long sessions | Memory trend, CPU/GPU, battery and thermal behaviour |

Run `npm run test:perf` with the same runner and browser; JSON evidence is saved to
`build/quality/frame-timing.json` and retained by the quality workflow for 14 days on ready PRs and main. Save a copy with the review.
`npm run test:perf:sync` does the same for saving progress to the account ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)):
a phone with two years of study (1,600 cards, 20,000 ratings from before sync) answers cards for 30 seconds with the first
upload running, and the report in `build/quality/progress-sync.json` gives frames, long tasks, requests, bytes, the time to
store an answer and the time for a new phone to restore everything. It is report only.
One press moves 43% of the card width over 30 steps. Release ends at a different settled card.
Quantiles use nearest rank. Elapsed time includes driver overhead and waits. Empty intervals fail
the run. Keep the app revision alongside the harness revision when testing another build.
Never compare pre-R63 release times with the corrected stroke. Chromium mouse/rAF measurements
are proxies, not touch-to-photon or presented-frame measurements. Playwright WebKit checks behaviour; physical
installed iOS/Android are needed to validate native feel. Measure actual frames with high-speed video or
platform traces when feasible. Keep noisy CI timing report-only until a stable regression threshold is established.

Research stretch goals, not replacement budgets: warm startup 300 ms, installed offline cold startup 1 s,
p95 touch-to-visible response 30 ms where feasible, under 1% missed frame opportunities, native refresh rate
where supported. Zero required network requests during offline study and zero lost/duplicated ratings are
functional invariants. No lower-priority gain may compromise higher priorities.

## Investigation order

1. Indexed review queries and startup dependency graph; avoid redundant local reads, eager module execution,
   and deterministic content transformation on each phone.
2. Speculative next-card preparation, durable rating handoff, interaction-aware scheduling; test failure and Undo.
3. Compositor/style invalidation, DOM copies, velocity continuity and native scroll timelines. Edge-back layout
   reads are done: a drag reads the stack's width once, and again only if the viewport changes mid-drag (#51,
   `gestures.spec.ts` counts the reads); its frame timing is not measured yet, as `test:perf` has no edge-back drag.
4. Listen memory, repeated decode and assembly, bounded caches; preserve one-recording background playback.
5. Service-worker healthy navigation, retry lifetime, verified assets and foreground scheduling; preserve rollback.
6. HTTP/3, static delivery, priority and compression only when they respect current cost and authorisation ADRs.
   Measure them with `npm run test:network` (decision 0073): requests, compressed bytes and waits behind a stand-in
   for Cloudflare's edge. It models multiplexing, compression and weak ETags, not QUIC or a phone's radio.

For each proposal include source location, why, before/after evidence, security/correctness/UX/maintenance checks,
tests, docs, risks and removal plan. Reject unmeasured complexity. Keep security/correctness investigations ahead
of optimisations that touch the same paths.
