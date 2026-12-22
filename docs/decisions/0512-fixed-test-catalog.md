# 0512 The journeys run on a fixed catalog, and one line names the Playwright release

**Accepted** on 21 December 2026. Amends [0218](0218-browser-start.md) and the test recordings of
[0050](0050-listen-on-the-phone.md).

Two things outside the app decided whether its tests passed. Adding 166 expressions
turned journeys red that had nothing to do with them (R425). An update of Playwright
changed the package and not the container of the update rehearsal (R494), and all
14 rehearsals failed.

**The catalog.** The local Worker of the browser tests is built from
`tests/fixtures/catalog.csv`, a copy of the published catalog of 21 December. New,
corrected or removed expressions no longer change it. Refresh it only when a test needs
a column or a card it lacks: that pull request runs every journey.

The published catalog keeps its own checks. The unit tests build it and check every row.
`npm run test:catalog` runs the journeys tagged `@catalog` on it, in both browsers: every
word of every language still fits a line. They run on each pull request that changes the
catalog and in Full. The update rehearsal, Quality and every deploy use the
published catalog, because those are about the release phones really get.

**Playwright.** `package.json` names the release. The rehearsal reads it when it starts and
takes the container of that release. A dependency update runs every journey and the
rehearsal on its own pull request ([0511](0511-journeys-of-the-area.md)), Dependabot's too, so it
merges proved or not at all.

The cost is a second copy of the catalog in the checkout (2.7 MB; Git stores equal files
once) and a journey that no longer meets the newest expressions unless it is tagged.
