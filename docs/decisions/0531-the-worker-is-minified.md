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

**Not measured.** The cold start itself: it needs the real Cloudflare network, so the gain is read from the size. After the
next staging deploy, look at Workers > `fluent-staging` > Metrics (CPU time, and the startup time Wrangler prints at deploy)
against the numbers of the deploy before.

**Stack traces.** A minified stack names `index.js:1:41027`. Wrangler 4.150.0 and later upload the source map with every
deploy, unless `upload_source_maps` is `false`, and Cloudflare maps the stack in Workers Logs back to the source files
afterwards, off the request, so it costs no CPU or size. The dry run writes the map next to the bundle (639 KiB before
minifying, 667 KiB after). That the upload works shows only at a real deploy: the first Worker error that a log shows after
this change must name `worker/src/...`. If it names `index.js`, set `"upload_source_maps": true` in the same two places.
Fault reports from phones are unrelated ([0484](0484-private-source-maps.md)); they are about the learner's scripts.

**Not chosen.**

- Minifying only the deploy and not local development: the journeys would test a different script from the one that
  runs.
- `upload_source_maps: true` at once: it changes nothing while the default is on, and it would fail a deploy when a map
  cannot be read.
- Dropping `console` calls or names (`drop`, `keepNames: false`): a few bytes more for losing the lines the owner reads in
  Workers Logs.

**Cost.** None on Cloudflare. A local stack trace in `npm run dev` is mapped by Wrangler, so it still reads as source.
