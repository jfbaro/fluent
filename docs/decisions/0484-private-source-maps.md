# 0484 Private source maps for the stacks in Health

Accepted on 21 December 2026. Completes [0481](0481-fault-reports.md) (fault reports) and amends
[0116](0116-faults-reach-admin-health.md), which published no source maps. Keeps [0019](0019-cost-ceiling.md):
one R2 read per request, no R2 write outside publishing.

**Context.** A fault report names places such as `index-B1c2D3e4.js:1:2345` in minified scripts. The owner asked for
the full stack saved on Cloudflare; read as columns of one long line, it takes a runbook and the live file to find
the code.

**Decision.**

- The learner build writes a source map beside each script (`sourcemap: 'hidden'`, without the sources' text). No
  comment in a script points to it, so the scripts' bytes and names do not change.
- Assembling a release sets the maps aside under `build/release/maps/`. They are not in the inventory: phones never
  download them, and they do not change the release.
- Publishing stores each map in R2 as `maps/<script>.map`, asked for by name only. The first map of a script is
  kept: a comment changed in the source changes its map but not the minified script, and the bytes under a key never
  change. Publish to production copies the maps of the release's scripts that production lacks, like library packs.
- The Worker serves `maps/` to no learner route. `GET /api/v1/admin/source-maps/<script>` gives one map to an admin,
  with one R2 read, kept by the admin's browser.
- Health and People decode a map in the admin's browser the first time a stack is opened and show, under each
  place, the source file from the repository's root, its line and column, and the function's name when the map has
  one.

**Not chosen.** Decoding in the Worker: a stack names up to 30 places in several scripts, more than two R2 reads in
one request. Maps keyed by their own digest: the admin would need the release's list to find them, a second read.
Public maps: they would cost phones nothing, but nothing needs them outside Admin.

**Limits.** The service worker (`sw.js`) keeps its places as they are: it has one fixed address for every release,
so a map under its name could not stay the same. A script whose map was first published from an older commit shows
that commit's line numbers; the code at them is the same, since the script is. Releases published before this
decision have no maps; their places show as before.

**Cost.** About 0.9 MB of maps per release in R2, uploaded only for new scripts. One R2 read per script an admin opens.

**Budgets.** The decoder and the stack's source lines add about 1.3 KB to admin scripts, which stay within their
77 KB (about 74.1 KB used). Learner scripts and the offline release do not change.
