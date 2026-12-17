# 0178 One full run for the release commit

**Accepted.** Amends 0061, 0025, 0063 and 0108. Keep quick checks, security and
both smoke runs on pull requests. Merges no longer queue full runs. Run CI
manually on main for a release. One unfiltered run includes quality, all
four parts in each browser and updates from every listed generation.

A missed journey can take longer to surface. Before either site changes,
even during setup, require the clean main commit and its successful manual
run. One green part per browser used to be enough. Check every part. Keep
the live generation check and the staging pass before production.
