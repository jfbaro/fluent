# 0532 Text files are stored once more, compressed as small as Brotli goes

Proposed on 22 December 2026. Nothing is built. It touches publication and the copy to production, so the plan comes
first ([CLAUDE.md](../../CLAUDE.md)). Refines [0073](0073-getting-the-most-from-http3.md), which named this and left it for
"if the owner wants it", and works with [0238](0238-immutable-edge.md) and [0019](0019-cost-ceiling.md).

**What Cloudflare does today.** It compresses every text file as it leaves, quickly: Zstandard on the Free plan for a browser that
asks for it (Chrome and Edge do), Brotli or gzip for the rest. In the table below its Brotli is about as big as Brotli level 4 and
its Zstandard as level 3 would give, so it works at a low level. The files never change, so the same work is repeated for each
learner. A file compressed once, slowly, at Brotli's top level is smaller.

**Measured on 22 December 2026**, bytes on the wire from staging (`curl` with each `Accept-Encoding`) against the same file
at Brotli level 11 (Node, release built from `049459c2`; staging and the build have the same raw sizes):

| File | Raw | Cloudflare gzip | Cloudflare Brotli | Cloudflare Zstandard | Brotli 11 |
| --- | --- | --- | --- | --- | --- |
| `catalog` | 992,371 | 353,652 | 347,312 | 343,444 | 275,503 |
| `audio-index` | 1,577,671 | 459,922 | 432,721 | 438,777 | 381,476 |
| `pt-BR` text | 477,018 | 162,005 | 162,871 | 159,195 | 132,819 |

The three together: 942,904 bytes with Cloudflare's Brotli, 789,798 with level 11, so 153 KB (16%) less on a first install, and about
70 KB less each time a release changes the catalog. All the text of a pt-BR install is about 1.3 MiB compressed today and about
1.1 MiB after. Compressing at level 11 takes about 2.3 s for the biggest file, once, at publishing.

**Plain reading of the gain.** About 5% of everything a first install downloads (the recordings do not compress), 0.2 s on a
good connection and about 1.5 s at 1 Mbps, once per install and after each content change. It is a smaller gain than the
learner page at the edge on production ([0306](0306-learner-page-at-the-edge.md)), which saves about 200 ms on every launch. Do
it after that release, not before.

**Proposed design.**

1. **Where.** Next to each text object (`assets`, `content`, `html`, `releases`; not recordings or maps) a second object under the
   same key plus `.br`. The first object never changes, so nothing under a key is overwritten ([0019](0019-cost-ceiling.md),
   immutability). The key rule (`OBJECT_KEY`) already allows it.
2. **Publishing.** The tool compresses at level 11 on the Mac and, before uploading, decompresses its own result and compares the
   digest of the original. The Worker cannot decompress Brotli (no `nodejs_compat`), so it only stores the `.br` object when the
   original under the same key exists with the digest named in the request, and records that digest in its metadata. A release
   without copies stays valid: the copies are an addition, not a required object, so `verifyRelease` and the manifest do not change.
3. **Serving.** For a whole `GET` of a text object, when the browser's `Accept-Encoding` (read from `request.cf.clientAcceptEncoding`,
   because Cloudflare rewrites the header the Worker sees) names `br`, read `<key>.br` and answer with `Content-Encoding: br`,
   `encodeBody: "manual"`, `Vary: Accept-Encoding`, and its own `ETag`. If the copy is missing, answer the original: that is a second
   R2 read, still within the two [0019](0019-cost-ceiling.md) allows. Everyone else, a `HEAD` and every range get the original as now.
4. **Phones.** A phone reads the answer as bytes, decoded by the browser, and checks them against the digest in the manifest
   (`fetchAndStore` in the service worker). Every installed version does this already, and a mismatch retries once with a fresh
   request. So an installed copy takes the same bytes it takes today, only smaller on the way.
5. **Copying to production.** `copy-release` copies each `.br` with its original, checks the digest of the decompressed copy, and a
   release without copies still copies as before.
6. **The outside check.** `check:site` asks every text file of the release once as `br`, once as `gzip` and once with no
   `Accept-Encoding`, decodes each, and compares its digest with the manifest.

**What can only be learned on staging.** Workers Cache keeps one stored answer per URL and per `Vary` value, and Cloudflare turns
Brotli into gzip or plain text for a browser that cannot read it. Whether a `gzip`-only browser gets a good answer after a
Brotli one filled the cache must be tried with `curl` on staging, in both orders, before production. If it is not right the
fix is the gateway pattern in Cloudflare's Workers Cache examples, or no Brotli copies.

**Not chosen.**

- Asking Cloudflare to compress harder: Compression Rules exist on the Free plan, but they choose only the algorithm, not the level.
- Serving Zstandard copies: not every browser reads them, and Zstandard at level 19 came out 9% smaller than at level 3 (my measure on
  the same files), against 16% for Brotli 11.
- A `br/` folder of copies: a second place to copy, list and clean up, for no gain over a suffix.
- Shared dictionaries (`dcb`, `dcz`): a delta against the previous release would be far smaller, but only Chrome and Edge ask for it,
  the Worker would have to build deltas, and Cloudflare's passthrough is still a beta.

**Cost.** About 1.5 MiB more in R2 for each release's text (the free 10 GB is not near), one more R2 read only for a release with no
copies, and about 40 lines in each of publishing, the copy, the Worker and the check.

**Before it is accepted.** The owner's go, a staging release with copies, and the `curl` table above measured again on staging
with copies, plus the two orders of the cache test.
