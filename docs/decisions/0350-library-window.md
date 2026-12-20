# 0350 Keep the library download moving on an iPhone

Proposed on 20 December 2026. Refines [0303](0303-library-download.md). Keep its limits: at most 64 files at
once, a slow stretch halves the number, a failure stops new files, and Study and updates keep their own slots.

On staging (generation 31) an iPhone on 700 Mbps Wi-Fi downloaded the library at about 1 MB per second. The
server was not the limit: from outside, 43 files fetched 64 at a time took 0.7 seconds, and each answer started
within about 0.1 seconds over HTTP/3.

Two things held the phone back:

- Every file wrote its receipt in its own IndexedDB transaction. Transactions on the same store run one after
  another, so 9,696 files meant 9,696 commits in a row. Now the receipts that arrive while one write is under
  way share the next write. A file still counts as done only once its receipt is on disk, so a resumed download
  never fetches a file twice.
- The download sent the library in groups and waited for the slowest file of each group before it started the
  next one. Now a window of files stays in flight and the next file starts as soon as one ends. The window
  grows and shrinks by the same rule the groups did.

Measured in WebKit (WebKitGTK 2.52, the engine behind Safari) writing 640 files of 30 KB, 64 at once: one
transaction per file reached 1,105 files a second with Cache Storage, grouped receipts reached 2,310. In
Chromium on Linux the whole synthetic library (9,651 files, 293 MB, 190 ms added to every answer) took
67.8 seconds before and 48.4 seconds after, with each file requested once. The iPhone itself still needs its
own measurement.

We kept the receipt store and Cache Storage as they are. A pack or zip file stays out (Jean's choice in 0303).
