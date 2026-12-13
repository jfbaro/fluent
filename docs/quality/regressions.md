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
| R4  | The Review button ran off the screen with 130% text                                           | `779b845` | `tests/browser/layout.spec.ts` › every screen fits at 130% text in English, Portuguese and French                |
| R5  | Scrolling tables in the admin could not be reached with the keyboard                          | `779b845` | `tests/browser/accessibility.spec.ts` › admin console, signed out and every section                             |
| R6  | Resending a code counted against the two-addresses-per-browser limit                          | `c9a5c26` | `tests/browser/sign-in.spec.ts` › two addresses per browser, then a 15-minute wait for a third                  |
| R7  | A backup made in the evening west of UTC was named with the next day's date                   | `d4b55c4` | `apps/learner/src/lib/backup.test.ts` › names the file with the learner's own date, not the UTC one             |
| R8  | In Safari, once the service worker controlled the page, tests got the real human check instead of the stand-in, so sign-in stalled | #7 | `tests/browser/sign-in.spec.ts` › once the service worker controls the page, the check still runs and the code is sent |
| R9  | On iPhone a sideways swipe before Show meaning did nothing at all, so swipes looked broken      | `4110612` | `tests/browser/study.spec.ts` › a sideways swipe before Show meaning turns the card with the finger and shows the answer, never a rating |
| R10 | A short flick held still for a moment before letting go still rated the card (stale release speed) | this PR | `tests/browser/study.spec.ts` › a short flick held still before letting go returns to rest and records nothing |
| R11 | The last two dates of the 30-day Progress chart ran together (“1112”) | this PR | `apps/learner/src/lib/progress.test.ts` › labels the 30-day chart weekly back from today, so the last two dates never touch |
| R12 | A Library search typed by one account showed for the next account signed in on the same tab | this PR | `tests/browser/library.spec.ts` › a search stays with its account: after sign-out the next learner sees an empty Library search |
| R13 | One tap on Delete expression removed a personal expression and its note with no question | this PR | `tests/browser/library.spec.ts` › deleting a personal expression asks first, names it, and Cancel keeps it |
| R14 | A long expression on a short phone pushed the meaning and Review off the card | this PR | `tests/browser/layout.spec.ts` › a long expression on a short phone keeps Show meaning, the meaning, both ratings and Hide card within reach |
| R15 | A setting chosen just before the app reloaded or closed was lost (IndexedDB write dropped) | this PR | `tests/browser/settings.spec.ts` › a choice reloaded at once is still there: the page can go away before the database write lands |
| R16 | Enter or Space on a focused control in Study revealed the card instead of activating the control | this PR | `tests/browser/study.spec.ts` › Enter on a focused control does what the control says, not Show meaning |
| R17 | Cancelling the share sheet still recorded today as the last backup | this PR | `apps/learner/src/lib/backup.test.ts` › making the file does not count as a backup; only a completed save does |
| R18 | Hiding from an expression's page said "Card hidden" with Undo even when the save failed | this PR | `tests/browser/study.spec.ts` › a failed hide on an expression’s page says so instead of “Card hidden” |
| R19 | Browser Back after signing out showed a blank Fluent splash instead of Sign in | this PR | `tests/browser/sign-in.spec.ts` › Back after signing out shows Sign in, not a blank screen |
| R20 | Opening a suggested match from Add expression and coming back erased the draft | this PR | `tests/browser/library.spec.ts` › looking at a suggested match and coming back keeps the draft |
| R21 | On iPhone and iPad, after a swipe the hidden haptic switch kept the focus, so keyboard shortcuts such as Z stopped working | this PR | `tests/browser/study.spec.ts` › after a swipe, Z still undoes and takes that rating’s toast away |
| R22 | Choosing UK accent changed the Settings summary to UK while US audio kept playing, and the note promised UK audio | this PR | `tests/browser/settings.spec.ts` › choosing UK says US English plays for now, and Settings shows the accent that plays |
| R23 | Check for updates said “Fluent is up to date” when offline or when the check got no answer | this PR | `tests/browser/settings.spec.ts` › checking for updates offline says so instead of “up to date” |
| R24 | Study and Progress tests failed in the hours around midnight in São Paulo, where the browsers run: a learning step or "today's" seeded reviews fell on another day | this PR | `tests/browser/progress.spec.ts` › a month of history: estimate, its change, recall, reviews and new cards per period, at any time of day |
| R25 | Publishing thousands of audio clips would fail on Workers Free: one check asked R2 about up to 20,000 objects in one request, past the 1,000 calls a request may make | this PR | `worker/src/publication.test.ts` › refuses a check with more objects than one Worker request may ask R2 about, before asking |
| R26 | In French on a 320 pt phone, “Activé” beside Smart download was pushed off the Downloads screen | this PR | `tests/browser/layout.spec.ts` › every screen fits at 320 pt in English, Portuguese and French |
| R27 | Top bar titles were cut with an ellipsis (“Nouvelles cartes par…”, “Add expres…”) and segmented labels spilled out of their segments (“36 500 jours”, “Aujourd’hui”) | this PR | `tests/browser/layout.spec.ts` › titles and segmented labels shrink to fit instead of being cut off, in French and Portuguese at 320 pt |
| R28 | An expression on its own page was split with an added hyphen (“bathwa-ter”) | this PR | `tests/browser/layout.spec.ts` › an expression on its page keeps every word whole: no hyphen is ever added, a long word makes the title smaller |
| R29 | Check marks and plus signs sat 3 px above the middle of the row text beside them | this PR | `tests/browser/layout.spec.ts` › checkmarks and plus signs sit in the middle of the row text beside them |
| R30 | A middle dot between facts lost its space (“Verbs ·Next review”, “recalls· small sample”) and could start a line | this PR | `tests/browser/layout.spec.ts` › a dot between facts has a space on each side and never starts a line |
| R31 | On the code screen a long email address broke inside its domain (“example.co / m”) | this PR | `tests/browser/layout.spec.ts` › a long email address breaks after its @, never inside the domain |
