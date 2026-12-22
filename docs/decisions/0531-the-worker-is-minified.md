# 0531 The deployed Worker is minified

Accepted on 22 December 2026. Refines [0238](0238-immutable-edge.md) and [0306](0306-learner-page-at-the-edge.md), which
turned the Worker's cache on in the same Wrangler files.

The Worker was uploaded as Wrangler bundled it, with every name and space of the code. Cloudflare reads and compiles that
whole script each time it starts a copy of the Worker in a place, and a cold start is the first request there. A smaller
script loads sooner. It costs nothing, and it needs no setting on the Cloudflare account.

**Decision.** `"minify": true` in `worker/wrangler.jsonc`, and `shareWorkerSettings` in `tools/release/sites.mjs` writes it, with
`cache`, to every site's Wrangler file in `setup:cloudflare` and in every deploy. A site file made before this decision gets
it at its next deploy, and `check:parity` shows the difference until both sites have it, as it does for any new setting.
Local development uses the same file, so the journeys, `npm run test:network` and the crowd test run the bundle that ships.

**Measured on 22 December 2026** with `wrangler deploy --dry-run` (Wrangler 4.176.0, on `049459c2`):

| | Uploaded | Gzipped |
| --- | --- | --- |
| Before | 288.96 KiB | 83.99 KiB |
| With `minify` | 192.72 KiB | 67.62 KiB |

A third less to read, and about a fifth less compressed. The 30 `@smoke` journeys in Chrome pass against the minified
bundle (the development Worker's script was 199,671 bytes). The exported names Cloudflare looks up (`LearnerStore`,
`LearnerPage`, the default handler) are kept. Nothing in the Worker reads a function or class name: the only
`error.name` read is the name the runtime gives a failed fetch, which minifying does not change.

**What staging showed, 22 December 2026 (generation 38).** Generation 37 was 289.49 KiB (84.01 gzipped) with a startup of 8 ms at
deploy. Minifying alone took the upload to 195.27 KiB (68.44 gzipped), as the dry run said. Generation 38 also added passkeys for
the Admin ([0535](0535-passkeys-for-the-admin.md)) and so uploaded 550.69 KiB (168.38 gzipped), with a startup of 27 ms at
deploy. The two changes cannot be told apart in the dashboard: its 24-hour figures per version (99th percentile) were CPU time
39 ms, 78 ms and 89 ms and startup 24 ms, 30 ms and 107 ms for generations 36, 37 and 38, over 3,210, 1,340 and 371 requests, and
generation 38's count is a few minutes of traffic right after the deploy. So the cold start gain of minifying is **still not
measured**. Measure it again on a staging deploy that changes little else, and when the passkey scripts are smaller.

Two things the dashboard did show, neither caused by minifying: 40 errors in Workers Logs in the last six hours, all
`Worker exceeded CPU time limit.` on `POST /api/v1/publish/missing` at 18:54 UTC during generation 37's publication (the
platform's limit, so the log has no stack); and 8 answers with status 503 on generation 38 that Workers Logs does not list as
errors.

**Not measured.** The cold start itself: it needs the real Cloudflare network, so the gain is read from the size.

**Stack traces.** A minified stack names `index.js:1:41027`. Wrangler 4.150.0 and later upload the source map with every
deploy, unless `upload_source_maps` is `false`, and Cloudflare maps the stack in Workers Logs back to the source files
afterwards, off the request, so it costs no CPU or size. The dry run writes the map next to the bundle (639 KiB before
minifying, 667 KiB after). That the upload works shows only at a real deploy: the first Worker error that a log shows after
this change must name `worker/src/...`. If it names `index.js`, set `"upload_source_maps": true` in the same two places.
On 22 December no script error had been logged since the first minified deploy (the only errors were the platform's CPU
limit, which has no stack), so this is still to be seen.
Fault reports from phones are unrelated ([0484](0484-private-source-maps.md)); they are about the learner's scripts.

**Not chosen.**

- Minifying only the deploy and not local development: the journeys would test a different script from the one that
  runs.
- `upload_source_maps: true` at once: it changes nothing while the default is on, and it would fail a deploy when a map
  cannot be read.
- Dropping `console` calls or names (`drop`, `keepNames: false`): a few bytes more for losing the lines the owner reads in
  Workers Logs.

**Cost.** None on Cloudflare. A local stack trace in `npm run dev` is mapped by Wrangler, so it still reads as source.
