# 0583 A later launch downloads nothing, and Full proves it

**Accepted** on 23 December 2026. Extends [0073](0073-getting-the-most-from-http3.md) and
[0580](0580-each-optimisation-names-its-check.md).

`npm run test:network` puts a stand-in for Cloudflare's edge in front of the local Worker: it compresses, and changes
tags the way Cloudflare does. It was run by hand on the day of 0073 and never again. No limit said when its numbers
were wrong, so the gain it had measured could go without anyone seeing it.

A launch after the first one asks for four things (the page, the service worker's script twice, and whether anything
is new) and receives 58 bytes. The limit is five requests and 500 bytes, in `tools/quality/budgets.json`, and Full
runs it (about 25 seconds). If the page or the script came back whole, one launch would go over it.

**What it leaves out.** The requests of a first install already have a limit in the action costs
([0343](0343-install-steps-file-at-first-install.md)), and what it downloads has one in the size budgets. Recordings
do not count: a runner has none, so the app asks for each missing one. Download library is skipped in Full for the
same reason and is still measured by hand.
