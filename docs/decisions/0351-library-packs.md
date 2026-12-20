# 0351 Download the library in packs, keep each recording on its own

Proposed on 20 December 2026. Changes [0303](0303-library-download.md) and [0350](0350-library-window.md):
Jean's earlier "no packs" choice gives way to his later ask that the download be fast for anyone, anywhere.

## Why

A library has about 9,700 recordings of about 33 KB. Each cold one waits 0.15 to 0.4 seconds for R2, which has no
region in South America, Africa or most of Asia. Even 128 files in flight left Jean's iPhone at 14.5 MB/s, against
45 MB/s for ready-made packs from the same bucket (0350). Copying the recordings closer to Brazil would help only
Brazil, and the edge cache cannot be warmed for one city from a scheduled job.

## What changes

- Publishing builds one pack per first two hex digits of a recording's digest: at most 256 packs of about
  1.2 MB. A pack is its recordings sorted by digest, end to end, under `/audio/pack-<digest of the list>.bin`. One new
  recording changes one pack.
- The audio index says only `packs: 1`. The publisher and the phone derive the same packs from it
  (`packages/shared/src/library-packs.ts`), so the index carries no offsets.
- Download library asks for up to 16 packs at once. For a pack it partly holds, the phone asks only for the byte
  ranges of the recordings it lacks, so no recording comes twice.
- The phone checks each recording's SHA-256 and stores it through the same code as a recording downloaded alone:
  the same address `/audio/<digest>.mp3`, the same headers (`Content-Type`, `Content-Length`, `ETag`) and the same
  receipt. Study, Listen, updates, cleanup and retiring recordings (0280) cannot tell the two apart.
- A pack is transport only. Its bytes live in memory until its recordings are stored, it is fetched with
  `cache: 'no-store'` so the HTTP cache keeps no copy, and it never enters Cache Storage or the receipts. A
  connection cut on the way is tried again; a pack that fails or does not match falls back to its recordings one by one.
- Recordings outside any pack, and every release published before this one, download one by one as in 0350.
- Production copies the packs from staging (copy-release.mjs). A pack's name fixes its contents, so the copy checks
  every recording inside it against its digest. The publish check accepts a key with no digest for this.

## Cost

R2 holds the library twice (about 290 MB more, inside the free 10 GB). A full download costs about 260 Worker
requests instead of 9,700. A resumed pack costs two R2 reads (size, then range), within 0019.

## Measured

`npm run test:network` with a synthetic 293 MB library and 190 ms per answer, cold edge, Chromium: 48.4 s with the
window of 0350, 12.4 s with packs (309 requests). Not yet measured on a real phone.

## Tests

`tests/browser/audio.spec.ts`, "library packs (decision 0351)": after a complete download, a failed pack and a cut
connection, every recording is stored on its own and no pack is in Cache Storage, the receipts or the HTTP cache; a
recording from a pack is stored exactly like the same recording downloaded alone.
