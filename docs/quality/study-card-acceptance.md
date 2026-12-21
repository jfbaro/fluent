# The study card against the handoff's acceptance plan

> Historical acceptance results for the builds reviewed below. 0165 changes result feedback and 0226 extends audio preparation.
> See [current requirements](../product/requirements.md) and the [recording inventory](../audio/audio-pipeline-spec.md#recordings-in-the-repository-manifests).

The ChatGPT handoff of 12 December 2026 came with a test plan (`ACCEPTANCE.md`). This is each of its rows for the
study card ([0030](../decisions/0030-two-grade-study-card.md), [0052](../decisions/0052-two-grade-card-as-built.md)),
the catalog row it needs and the recordings, walked one by one. **Met** names the test that shows it. **Different**
names the decision that chose otherwise. **Open** says what is still needed; most open rows need a physical phone or
people, which no automated run can stand in for. Listen's rows (L01 to L09, A01 to A11, A13 and section 5) are walked
in `listen-acceptance.md`, which comes with Listen (pull request 28).

Stage reached: implemented, and tested on a phone-sized screen in Chrome (here and in CI) and in Safari's engine,
WebKit (in CI). Not yet: checked on physical phones, tried by learners, released.

The walk found four bugs in Undo, each fixed with a regression test that failed first: R35 (a rating given again lost
its early review mark), R36 (Undo on the short wait screen lost its card when the wait ended), R37 (a tap on a sheet
sliding away still pressed a row) and R38 (a double tap on Undo turned the card it brought back).

## Set up and run (section 1)

| Command | Result |
| --- | --- |
| `npm run content` | 3,022 cards, "sensible default" among them ([catalog row](#the-card-the-mockups-show)). |
| `npm run audio:plan` | Works with no credentials: 71 prompts in each of the four languages and every card's lines. |
| `npm run format:check`, `npm run check`, `npm run check:unused` | Clean: 0 errors, 0 warnings, nothing unused. |
| `npm test` | Every unit test passes, including the regression register and the motion token check. |
| `npm run test:browser` | Chrome locally and in CI; Safari (WebKit) in CI only, as there is no WebKit in the cloud workspace. |
| `npm run test:regressions` | Part of every browser run; R9, R10, R14, R16, R21 and the other existing cases are kept. |
| `npm run render:screens` | Day and Night renders beside the mockups in `docs/design/rendered/compare/` (03, 05, 06). |
| `CPU_SLOWDOWN=4 npm run test:perf` | Three runs, below under section 6. |

The handoff's opt-in pilot beside a "Classic" layout is not built: decision 0030 replaced the four swipes for
everyone, so there is one layout, and the tests cover the move from the old one instead.

## Study (S)

| Row | Result | Evidence |
| --- | --- | --- |
| S01 layouts | Different, migration met | One layout, no pilot or Classic (0030, 0052). A four-way layout from before 0030, as a phone or an older backup holds it, starts at the default and shows a one-time note that says "Left used to mean Effortless" only when it did. Unit: `gestures.test.ts` › starts a four-way layout from before 0030 at the default; rejects layouts that are not one rating per side; never loses a rating, whatever sequence of choices. Browser: `gestures.spec.ts` › learners who used the four swipes (both tests); the Swipe guide swaps the sides, and Reset restores the default. |
| S02 front | Different (0059), met | Since 0059 the front rates too, as the back does. `study.spec.ts` › the front shows the expression, its player, both ratings, Mastered, Hide card and the plan count (no meaning in the page, so nothing early reaches a screen reader); a tap on the back turns it back to the front; a Missed it or Knew it swipe on the front rates the card; Missed it rates from the front by swipe, button or key, also after turning back ([0096](../decisions/0096-missed-it-rates-from-the-front.md)), and `gestures.spec.ts` checks its label, slide and Undo in all four languages and with Reduce Motion; R9; the keyboard: Space turns the card either way, 1, 2 and 3 rate from either face. |
| S03 no accidental rating | Met | R10 covers a short flick held still. R469 checks all four directions from buttons. R470 checks that returning to Play stays silent. R472 checks that returning to Translate preserves the translation and that only a completed swipe rates. A double tap on the card, a tap on a rating during a turn and a long press on either face leave the rating alone. Vertical drags scroll long text. A rating key pressed mid-turn lands the turn and rates. |
| S04 two grades | Different (0059), met | Two grades on the sides, plus Mastered (FSRS Easy, 4) up, on a button and key 3 (0059). Exactly one saved grade: the swipe tests on each face, the buttons test, the up swipe test and the keyboard test check what the phone saved (4 on its own key saves nothing). Swapped sides: `gestures.spec.ts` › the Swipe guide … study follows, and it follows the swipe layout, for the buttons and the keyboard too. Due times: unit `scheduler.test.ts`, including Mastered coming back after more than five days. There is no Review sheet: every swipe has a button on the card and a key (0052). |
| S05 swipe physics | Met, phone open | R10 (a short flick held still returns); a short or reversed drag returns to rest; a drag cut short when the app loses focus, and a touch the phone cancels mid-swipe, return to rest with no label left behind. Unit `swipe.test.ts`: release speed, axis lock on a diagonal, the 28% threshold and the 44 px flick, a drag that turned back. One haptic at the commit point: `gestures.spec.ts` › crossing the commit distance ticks the iPhone haptic switch; Android vibrates once. Two fingers: the card follows only the first (code); not run on a phone. |
| S06 reading and controls | Met, phone open | Text that scrolls: a sideways touch swipe that starts on the meaning rates the card, and up and down never act. R16 (Enter and Space on a focused control do what it says), R21 (focus never stays on the hidden haptic switch). The copy of the face laid over a turn is inert and hidden from screen readers (`card-turn.ts`). R14 and the rating name tests keep every control in reach at 320 pt. Edge Back: `gestures.spec.ts` › installed iPhone app. Pinch and the iPhone's own Back gesture need a phone. |
| S07 hide | Met | `study.spec.ts` › Hide card asks first on either face; Cancel keeps the card, and hiding gives no rating; Undo after hiding brings the card back on the face it was hidden from; "Don't ask me again"; More actions › Undo still brings a hidden card back after its toast has gone; a studied card hidden and restored in the Library keeps its memory, and no rating is added. A hidden card is out of today's plan at once (the count drops); Listen leaves hidden cards out (its L08). |
| S08 Undo | Met | Toast: Undo brings the card back on the face it was rated from. Z: R21. More actions: R35, five seconds after the last card's rating, on All done: same card, its answer, its memory, one review fewer, the count back, and a rating given again is still the early review it was. R36: Undo on the short wait screen keeps its card when the wait ends. One Undo per action: holding Z down undoes once; R33 (a double tap on More actions › Undo); R34 (a double tap on the toast's Undo). |
| S09 failed saves | Met | A save that fails keeps the card on screen and says so; a rating that could not be saved can be given again, and pressed twice it is saved once; an Undo that could not be saved keeps the rating, says so, and works when tried again; R18 (a failed hide on an expression's page). |
| S10 hints and timing | Met | `gestures.spec.ts` › the gesture demonstration on a phone’s first card (decision 0290): a hand turns the card, shows each swipe’s name in order, turns it back, and acts on nothing; a touch, a key or Skip stops it; Show the gestures plays it again. Mid-turn key: as in S03 (decision 0021). Reduce Motion: what each swipe did fades in place, and the turn, the exit and Undo use a fade. `study.spec.ts` › a revealed card returns to its question after two minutes away. |

## The card the mockups show

"sensible default" is a real card (`content/catalog/catalog.csv`, ID `en-dfcb79d744e19246`) with its
meaning and example in all four languages, checked by `build-content.test.mjs` › has the card the study mockups show,
in all four languages. Its recordings are in the manifests.

## Recordings (A12)

| Row | Result | Evidence |
| --- | --- | --- |
| A12 recording plan | Met, French open | Decision 0046. `npm run audio:plan` needs no key and lists 71 prompts in each of en, pt-BR, es and fr, and each card's lines. `tools/audio/test_audio_tools.py`: records every line once and counts the characters (a rerun records nothing twice), stops at the monthly cap and carries on next time, a refused key stops the run, a failed clip is recorded again, master writes the Study and Listen manifests. The December run recorded 13,808 clips in English, Portuguese and Spanish, inside Google's free tier. The check cleared all but 826: 817 are probably fine and kept, 9 failed three takes and are left out until a person listens; a verdict keeps or retakes a clip, and a line whose words change starts again from its first take (decision 0053, which also covers changing one prompt). French waits for January's free characters. The six sound cues are not recordings: the phone makes them (Listen's decision 0051). |

## Visual quality, motion and devices (section 6)

| Check | Result | Evidence |
| --- | --- | --- |
| Renders, Day and Night, beside the mockups | Met | `docs/design/rendered/compare/03`, `05` and `06` beside the handoff's own mockups, which are now Day mockups 03, 05 and 06. |
| 320 and 390 pt, four languages | Met | `layout.spec.ts` › at 320 and 390 pt both ratings keep their names on one line in every language, at one size and at least 16 px. |
| 130% text | Met | `layout.spec.ts` › every screen at 130% text (R4). The largest accessibility size is not run. |
| Long expression, long translation | Met, partly automated | R14 (a long expression on a short phone keeps the meaning, the ratings, Mastered and Hide card within reach on both faces). A long answer scrolls inside the card under a fade (`Study.svelte`); no test of its own. |
| WCAG 2.2 AA | Met | `accessibility.spec.ts` checks the study states in Day and Night. |
| 44 pt targets | Met | Rating buttons are 64 pt tall, Hide card and Undo 44 pt or more (`--tap`). |
| VoiceOver, TalkBack | Open | Not run. |
| Frame timing, 4x CPU, three runs | Met for the drag | `npm run test:perf`: the drag kept p95 at 16.8 ms with no frame over 20 ms in all three runs. The fly-out and the turn each had at most one 33 ms frame in a run. Pushing to the Library had a 116 ms frame at worst (that screen is older than this work). Chrome DevTools traces on a phone are not taken. |
| Entry JS and CSS at most 150 KB | Met | About 105 KB of scripts and 8 KB of styles, compressed (`npm run check:size`), before Listen. |
| Physical iPhone, installed iPhone app, Android, installed Android app | Open | Needs phones. |
| Hands-on trial with both hands, a new and a returning learner | Open | Needs people. |

## Report (section 7)

Pull requests: [30](https://github.com/jfbaro/fluent/pull/30) (the card, decision 0052) and the one that adds this
walk with the four Undo fixes. Stage: implemented with local fixtures and tested in two browser engines; recordings
made and checked by Whisper, not yet reviewed in the app; not device-validated; not released.
