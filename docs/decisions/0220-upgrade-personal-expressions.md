# 0220 Rename the old personal expression store offline

**Accepted.** Both `mine` (32be6d3) and `personal` used version 1 of the account database.
We cannot identify the builds for generations 1 and 2. Opening an old library at version 1
skipped the upgrade and left the first card waiting for a store that did not exist (R236).

Open the installed version. Only a version 1 library missing `personal` needs a second open
at version 2. Rename `mine` in the upgrade transaction. The keys and records already match.
An abort leaves version 1 intact. No copy, reset, network request or new submission is needed.

The manifest advertises reading versions 1 and 2. New records still use the version 1 format.
Keep new and existing `personal` libraries and the account shell at version 1 for rollback
([0108](0108-every-release-is-rehearsed-on-old-phones.md)). A build that requests version 1
cannot open version 2. A rollback after the rename must include this reader.
