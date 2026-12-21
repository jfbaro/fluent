# Listen against the handoff's acceptance plan

> Historical acceptance results for the builds reviewed below. 0160 adds the temporary English choice and 0209 changes the player controls.
> See [current requirements](../product/requirements.md) and the [recording inventory](../audio/audio-pipeline-spec.md#recordings-in-the-repository-manifests).

The ChatGPT handoff of 12 December 2026 came with a test plan (`ACCEPTANCE.md`). This is each of its Listen rows,
walked one by one when Listen was built ([0050](../decisions/0050-listen-on-the-phone.md),
[0051](../decisions/0051-listen-plays-one-recording.md)) and again when it became one long playlist
([0071](../decisions/0071-listen-plays-one-long-playlist.md)), and once more when it went on to the whole catalog
([0099](../decisions/0099-listen-plays-missed-expressions-then-the-whole-catalog.md)). Rows that 0071 or 0099 changed say **Different**. **Met** names the test that shows it. **Different** names
the decision that chose otherwise. **Open** says what is still needed; most open rows need a physical phone, which
no automated run can stand in for.

Stage reached: implemented and tested with local test recordings (tones). The recorded voice (decision 0046)
came with [PR 35](https://github.com/jfbaro/fluent/pull/35). Not yet: the recordings heard in the app by a person,
and checked on physical phones.

## Selection (L)

| Row | Result | Evidence |
| --- | --- | --- |
| L01 unlock | Different | The owner's rule (0050): 5 different expressions with a recent miss, not "10 ratings on 5 cards". Unit: `listen-selection.test.ts` › Listen unlock; browser: `listen.spec.ts` › unlocking (0 of 5, 4 of 5, open). Personal cards never count. |
| L02 no recent misses | Different | 0099: misses come first, then the whole catalog, so Listen is never empty once unlocked. Unit: the miss list still drops cards without a recent miss, even with an old one. Browser: after Back, the screen says no missed expressions are waiting and the catalog plays on. |
| L03 first rating of the day | Met | Unit: samples the first rating of each day, by time then by the order it was saved. |
| L04 days | Met | Unit: uses the latest five rated days, whatever the gaps. Days are the recorded study day. |
| L05 worked example | Different | 0071 plays the hardest first: unit plays D, F, C, B, A and leaves E out. |
| L06 ten hardest, easiest first | Different | 0071: every card with a recent miss, hardest first, no cap; 0099 adds Shuffle for these and then the whole catalog, the first 30% very difficult and difficult only, easier ones mixed in more and more after that. Unit: twelve cards play L to A, 400 cards all play, and the catalog order (`listen-selection.test.ts`). Browser: twelve expressions, the one missed on two days first; Shuffle changes the order from the next expression. |
| L07 full tie | Met | Unit: breaks a full tie by card ID, whatever the input order (A to L). |
| L08 unavailable cards | Met | Unit: hidden, retired and personal cards stay out, one card is a list. A saved place drops a card hidden since (`listen-pass.test.ts`). Browser: a card with no recording in the Meaning language is left out and the screen says so. |
| L09 frozen list | Different | 0071 and 0099: what a pass has played is kept, the rest is ranked again when Listen opens, and a miss newer than its last hearing plays next, right after the expression it stopped on. Unit: `listen-pass.test.ts`. Browser: Back pauses and Listen offers to resume; Start from the beginning; three new misses come right after the place, which is kept. The saved place lives in the account's own database, so it cannot cross sign-out. |

## Audio and media (A)

| Row | Result | Evidence |
| --- | --- | --- |
| A01 waits and speeds | Met, phone open | Unit: every wait exact in real time at each speed and in both modes; speech slows, the wait does not. Pitch kept with `preservesPitch`; drift on a real phone not measured. |
| A02 pause and changes | Met, partly automated | Unit: a change to 5 or 10 seconds is announced once at the next expression. The 2-second pause has a visible countdown and no recorded announcement (0427). Browser: "From the next expression" shows, and a change back cancels it. A new speed applies at once, from the same moment (0099, R104). The countdown holds while paused (implementation); no automated check of the 7 s example. |
| A03 transport | Met | Browser: Hear meaning now; Previous, Next and the list sheet move by whole expressions; Next while paused stays paused; Next on the last starts the next pass (0071) and the list sheet marks what played. Previous on the first restarts it. |
| A04 guidance | Met | Unit: Guided introduction once, Minimal after, an explicit choice wins, no order claim for one expression. Browser checks the three values per menu and dismissal (R169, R227). Choices are per account. |
| A05 languages | Met, partly automated | Narration follows the interface, meanings the Meaning language, expression and example are English; Translate to plays no part. Browser: French (no recordings) is named with what to do; Portuguese leaves one card out. The full 4 by 4 grid is not automated. |
| A06 landmarks | Different | 0071: five, three and the last one near the end of a pass, never halfway or hardest. Unit: bridges and landmarks on a Guided pass of twelve; never two landmarks together; Minimal uses sounds alone with one bridge at the middle of a long list. |
| A07 heard count | Met | Unit: counts A only when B was skipped part way; a skipped wait still counts, skipped speech does not; a card counts once. A pass resumed after the app closed ends with the finish sound alone. |
| A08 closing | Different | 0071: no goodbye, as the next pass follows. Unit: the summary for 1 to 30, nothing otherwise, then the finish sound, at the end of a pass only. Browser: a pass played to its end starts again from the hardest by itself. Pause and Back play no closing. |
| A09 interruptions | Open | Implemented: one source at a time (a generation counter drops stale loads), a refused play asks for a tap, an unexpected pause shows Restart expression. Needs a phone: calls, Bluetooth, long hidden playback. |
| A10 offline | Met, phone open | Browser: a list played once resumes after the app was reloaded with no network. A pass plays offline as far as it was downloaded (0071). Locked-screen playback needs a phone. |
| A11 failures | Met, partly automated | Unit: wrong bytes are refused (invalid), unpublished (missing), network down (offline), Cancel ends quietly. Browser: missing language. Full storage shows its own message (not automated). Study is untouched by any Listen failure. |
| A12 recording plan | Elsewhere | The recording tools (Google Chirp 3 HD, decision 0046) are the recorded voice work, not Listen's code. Listen's side: the 71 recorded cue IDs, of which a pass can say 60 (unit test), and a missing A or B guide line falls back to its sibling. |
| A13 optional audio | Met | Unit (`release.test.ts`, `build-content.test.mjs`): a release without Listen is valid, and Listen indexes are optional objects (assembled with `required: false`), so they never block a release. Listen fetches whole files, each checked against its digest; Study's range requests are unchanged. |

## Privacy and offline (section 5)

| Check | Result | Evidence |
| --- | --- | --- |
| No rating, plan or Progress change | Met | Browser: `listen.spec.ts` › privacy (reviews unchanged). |
| No list, order, ID or count leaves the phone | Met | Browser: no request or body names a card; the only POST is the daily usage summary, with nothing about Listen. |
| No Listen statistics, Study timers held | Met, partly automated | Browser: no usage counter mentions Listen. Study's card clock and usage session pause while Listen is open (implementation); the 20-minute comparison is not automated. |
| Sign-out, another account | Met | Signing out or switching account stops Listen at once; the saved place is per account. |

## Visual quality, motion and devices (section 6)

| Check | Result | Evidence |
| --- | --- | --- |
| Renders, Day and Night | Met | `docs/design/rendered/{day,night}/17` to `24`, and `compare/19` to `21` beside the handoff mockups. |
| Single time instead of option 2's two | Met | The player shows only the countdown; the chips say "Time to think" and "Speed 1×" (handoff 5.2). |
| WCAG 2.2 AA | Met | Browser: `accessibility.spec.ts` checks every Listen state in Day and Night, and the locked screen and Settings › Listen at 320 pt. |
| Entry JS and CSS at most 150 KB | Met | About 109 KB of launch scripts and 10 KB of styles, compressed (`npm run check:size`). |
| 130% text, largest text, VoiceOver, TalkBack | Open | Not run. |
| Frame timing with 4x CPU slowdown | Open | `npm run test:perf` has no Listen path yet. |
| Physical iPhone, installed iOS app, Android, Waze, 20 minutes | Open | Needs phones and a passenger. |

## Study rows (S01 to S10)

The study card has its own walk, [study-card-acceptance.md](study-card-acceptance.md). Listen reads only saved
ratings, so it works whatever grades the card offers.
