# 0350 Keep the library download moving on an iPhone

Proposed on 20 December 2026. Refines [0303](0303-library-download.md). Keep its other limits: a slow
stretch halves the number of files in flight, a failure stops new files, and Study and updates keep their own
slots.

On staging (generation 31) an iPhone on 700 Mbps Wi-Fi downloaded the library at about 1 MB per second.

Each recording is about 33 KB, but a cold one waits 0.15 to 0.4 seconds for R2. R2 has no region in South
America, so a request that enters at São Paulo (GRU) reads the bucket in eastern North America. The download
sent the library in groups and waited for the slowest file of each group before it started the next one, so
most slots sat idle.

Now a window of files stays in flight and the next file starts as soon as one ends. The window starts at 4,
doubles after each window that arrives within 15 seconds and stops at 128, not 64.

Jean's iPhone (iOS 27, WebKit, Wi-Fi, colo GRU) measured each way on 20 December with a temporary test Worker
that reads the staging recordings:

| Way | MB/s |
| --- | ---: |
| One large file, network only | 67 |
| Groups of up to 64, as before | 2.6 |
| Window of 64 | 9.0 |
| Window of 128 | 14.5 |
| Window of 64, nothing stored | 8.4 |
| Recordings already in the São Paulo edge cache | 54 |
| Ready-made packs of 100 recordings | 45 |

Storing on the phone took 1 to 5 ms per file. An earlier test on the same phone wrote about 54 MB/s, so storage
does not limit the download.

At first we did not choose ready-made packs: they add a second copy of the recordings in R2 and a new published
format, against 0303. Jean then asked for a download that is fast anywhere in the world, so packs came in
[0351](0351-library-packs.md), as transport only, with each recording still stored on its own. A warm-up of
the edge cache is also out: a scheduled job cannot choose the São Paulo location.

The real app on staging measured 1 MB/s where the test Worker's copy of its old way measured 2.6. That gap is
not explained yet. Measure the real app again once this reaches staging.
