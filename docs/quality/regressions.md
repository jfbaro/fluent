# Regressions

Every bug that reached a build gets an ID here and a test that failed before the fix. The test carries the ID in
its name, and browser tests also carry the `@regression` tag, so the bug cannot come back unnoticed:
CI runs every test on every change, and `tools/quality/regressions.test.mjs` fails if an ID here has no test or a
test names an ID that is not here.

**How to add one.** Write the test first and watch it fail; fix the bug; add the next ID below with the issue or
commit, and put `(Rn)` at the end of the test name. `npm run test:regressions` runs only these tests.

| ID  | Bug                                                                                           | Fixed in  | Test                                                                                                            |
| --- | --------------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------- |
| R1  | Restoring a backup did not bring back the learner's settings                                  | `0fcf3ce` | `apps/learner/src/lib/backup.test.ts` › round-trips cards, reviews, personal expressions and settings           |
| R2  | The backup file picker did not hand the chosen file to the restore                            | `0fcf3ce` | `tests/browser/data.spec.ts` › a backup saved on one phone restores the history on another                      |
| R3  | Restore failed on a file held in reactive state and could apply half a file                    | `779b845` | `apps/learner/src/lib/backup.test.ts` › restores a file held in reactive state, all or nothing                  |
| R4  | The Review button ran off the screen with 130% text                                           | `779b845` | `tests/browser/layout.spec.ts` › every screen fits at 130% text                                                 |
| R5  | Scrolling tables in the admin could not be reached with the keyboard                          | `779b845` | `tests/browser/accessibility.spec.ts` › admin console, signed out and every section                             |
| R6  | Resending a code counted against the two-addresses-per-browser limit                          | `c9a5c26` | `tests/browser/sign-in.spec.ts` › two addresses per browser, then a 15-minute wait for a third                  |
| R7  | A backup made in the evening west of UTC was named with the next day's date                   | `d4b55c4` | `apps/learner/src/lib/backup.test.ts` › names the file with the learner's own date, not the UTC one             |
| R8  | In Safari, once the service worker controlled the page, tests got the real human check instead of the stand-in, so sign-in stalled | #7 | `tests/browser/sign-in.spec.ts` › once the service worker controls the page, the check still runs and the code is sent |
| R9  | On iPhone a sideways swipe before Show meaning did nothing at all, so swipes looked broken      | `4110612` | `tests/browser/study.spec.ts` › a sideways swipe before Show meaning pulls the card a little, springs back and points to Show meaning |
