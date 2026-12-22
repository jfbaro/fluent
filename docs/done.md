# When a change is done

Read this before starting any change, and again before opening the pull request. It is the whole rule: ten items,
checked on every pull request by the job **Done** (`tools/quality/done.mjs`) and the jobs named below. The
[commandments](commandments.md) explain the why.

1. **One change, in the areas it names.** Name the areas from `tools/quality/areas.json`. A file outside them needs a
   reason in the pull request. *(Done)*
2. **A bug starts with a test that fails without the fix.** A bug someone could see in the app takes the next R number
   in [regressions.md](quality/regressions.md). A fix to a test or a tool keeps its test and takes no number. *(Done)*
3. **Changed behaviour changes its promise.** The sentence in the [contract](product/contract.md) or the
   [requirements](product/requirements.md) and the test that proves it change in the same pull request. *(Done, and
   Checks for a promise without its test)*
4. **The journeys of the area pass in Chrome and Safari.** `npm run test:area` runs the same ones here. *(Area
   journeys)*
5. **Nothing is left over.** No unused code, copy, test, file or document. *(Checks)*
6. **Copy is in the four languages**, and reads as if written in each. *(Checks for presence, review for the reading)*
7. **A choice of direction has a decision record**, listed in the [index](decisions/README.md). *(Checks)*
8. **The size and cost budgets hold.** Raising one needs its reason in the pull request. *(Checks for size, Full for
   cost)*
9. **The documents and diagrams of the area are true.** Changing storage, bindings, the service worker or publication
   updates the [diagrams](architecture/system-diagrams.md), or says why they still hold. *(Done)*
10. **The pull request says what ran and what did not**, such as a real iPhone or a real Android phone. *(Done)*

Check the description before opening it: `npm run check:done -- description.md`.

## Merging

- **One at a time.** Several agents work on Fluent. Only one brings changes into `main` at a time: before merging,
  see that nobody else is merging, bring the latest `main` into the branch and wait for green checks on that commit.
  If `main` moves first, do it again.
- Merge on green only. Never skip, weaken or rerun a test to get there: find out why it failed.
- Full does not run between changes. It runs once, on `main`, when a batch is complete ([deploy.md](operations/deploy.md)).

## When a batch is complete

The owner asks for these by name. Each starts only when the one before it is clean.

1. **Consolidate** ("consolide"): `npm run consolidate`, on `main`, in about a minute. It runs the quick checks and the
   build, then lists what the batch left behind: code only tests use, documents nothing points to, old skips, decisions
   still Proposed. Fix or explain each line in one pull request. A test, a feature or copy leaves only when the owner
   has seen it on a list; a regression test only when its feature is gone too ([0516](decisions/0516-consolidate.md)).
2. **Verify** ("verifique"): `npm run test:full`, once, on that commit. Every journey, promise, update rehearsal,
   security and cost check.
3. **Staging**: publish, then `npm run verify:staging`, then [ten minutes on an iPhone](quality/iphone-script.md).
4. **Production**: only when the owner says so.

## Every Monday

The [weekly report](https://github.com/jfbaro/fluent/actions/workflows/weekly-report.yml) says whether changes land without
breaking others ([0517](decisions/0517-weekly-report.md)). Take the worst line and fix its cause before new work: a test that
passed and failed on the same commit first, then a promise without a proof, then a size near its limit.
