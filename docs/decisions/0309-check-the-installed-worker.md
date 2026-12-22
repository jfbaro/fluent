# 0309 Ask the browser which worker controls Fluent

Accepted on 19 December 2026. Refines [0091](0091-install-screenshots-and-pwa-check.md).

The [Full run on e55efc7e](https://github.com/jfbaro/fluent/actions/runs/50497256271/job/155812564642)
stopped when the build moved registration into a shared module. The pinned checker reads
scripts named in the HTML and misses imported modules. Finding a file at `/sw.js` alone
cannot prove that a phone uses it.

Keep the same checks and require a fresh Chromium phone to load Fluent. Both the active
worker and the one controlling the page must be this site's `/sw.js`, with scope `/`.
Only then accept either warning about the checker missing the registration or its URL.
Any failure or other new warning still stops the release. This costs one local browser
launch and keeps the phone's download and startup unchanged.
