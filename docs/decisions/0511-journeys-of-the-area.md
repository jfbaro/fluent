# 0511 A pull request runs every journey of what it touches

**Accepted** on 21 December 2026. Amends [0061](0061-quick-pull-requests-full-tests-before-a-release.md),
[0178](0178-release-on-demand.md) and [0198](0198-light-and-full.md).

A pull request ran 30 of 707 journeys. Between 18 and 21 December 200 pull requests merged,
and Full was the first to run the rest: 34 of its 48 runs since 17 December were red. Some
journeys had not run since the behaviour they describe changed (R472, R495).

[`tools/quality/areas.json`](../../tools/quality/areas.json) maps folders to areas and areas
to files of journeys. For each pull request, CI

- runs every journey of the areas it touches in Chrome and Safari, beside the smoke ones,
  in up to six parts for each browser;
- rehearses the update from every production generation when the change can reach how
  phones update: the service worker, publication, migrations, the release tools or a
  dependency;
- runs every journey when the dependencies change;
- checks the size budgets, which only Full did.

`npm run test:area` runs the same journeys on this machine. A new folder without an entry
takes the wide area of the folder above it. The unit tests refuse a file of
journeys that no area runs.

Changes to one area run in a few minutes. A change to code every screen uses runs the
journeys that cross the app and those of the look, not the whole suite: Full keeps that
job, once for each batch. Over the last 52 changes to `main`, the median would have
run about 30 minutes of Safari journeys, split into parts that run side by side. The runners cost
nothing for a public repository ([0054](0054-the-repository-is-public.md)).
