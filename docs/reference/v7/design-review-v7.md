Read the spec, contracts and source. Now checking their test evidence and screenshots, then rendering the preview myself.



Rendering confirms the fixed frame. Now re-running the same sweeps as last time: sizes, languages, long content and double taps.



Core loop checks pass on my own run. Finishing the remaining screens (capture, Progress, Settings, sign-in, admin, dark mode, desktop), then writing up.



Nearly done: last look at the admin and sign-in screens, then the write-up.

# Fluent v7 kit: design re-review

## Verdict

- **Direction: approved**, as before.
- **Start of implementation: approved.** Both blockers from the last review are closed, and I confirmed that on my own run, not from the kit's test results. Build the first vertical slice now. A third round on documents would return less than one day with the app on a phone.
- **Release: no.** Nothing has run on a device, and the kit's own VALIDATION.md says so plainly.

## What I did

I read the spec, the contracts that bear on the experience, the reference's source and its test scripts, and skimmed the performance and API contracts. I rendered `preview.html` and `progress-preview.html` in Chromium on this Mac at 320×568, 360×740, 375×667, 390×844, 430×932 and 1440×900. Mouse clicks stood in for taps. As before, I used no phone, iOS Safari, installed PWA or screen reader.

## What v7 fixed, re-measured

| Finding                 | My re-measurement                                                                                                                                                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1. Rating targets move | Seven sample cards × four languages at five phone sizes: one rectangle for the action row and one for the tab bar at each size, on both faces. The headword did not move on reveal. With my long test card, content scrolled inside its region and the bars stayed put. |
| C2. Double tap rates    | Double-click on Reveal: revealed, no rating. Double-click on a rating mid-deck: one rating, next card not revealed. Double-click on the last rating: one rating, completion stays, action row empty.                                                                    |
| C3. Three documents     | One spec, EXPERIENCE.md reduced to a pointer, one token file, the reference generated from source.                                                                                                                                                                      |
| I2, I5, I8, I9          | Reload opens on the question face. Capture is a top sheet with Save well above the keyboard zone, and Return saves. Back closes the sheet and the details page. "Stop reviewing" exists.                                                                                |
| Icons, contrast         | Settings is sliders, Study is a card. The field boundary computes to about 3.7:1.                                                                                                                                                                                       |

The validation file states every limit of its own evidence (synthetic text for three languages, keyboard-dispatched reveals, simulated 200%), and I found no overstated claim in it.

## Scorecard

| Dimension                 | Before | Now | Why                                                                                                      |
| ------------------------- | ------ | --- | -------------------------------------------------------------------------------------------------------- |
| Product focus             | 8      | 9   | The extra modes, favorites and milestones are gone.                                                      |
| Simplicity                | 6      | 7   | Fewer settings and two status labels; still nine dropdowns and three end-of-day states.                  |
| Intuitiveness             | 6      | 7   | Captions teach the ratings; one caption repeats its label, and "FSRS" and "36500" are shown to learners. |
| Visual craftsmanship      | 5      | 7   | One token source and a calm entry layout; a handful of visible defects below.                            |
| Interaction craftsmanship | 4      | 7   | Frame, guard, history and an undo key all work.                                                          |
| Information architecture  | 7      | 8   | Knowledge now sits above the period selector, which defaults to 30 days.                                 |
| Typography and layout     | 5      | 7   | Two weights, left axis, italic citation in full contrast. Desktop is unfinished.                         |
| Motion                    | 5      | 6   | One timing table; still not judged on a device.                                                          |
| Accessibility             | 6      | 7   | Platform text size, a larger-text option, forced-colours support; untested with a screen reader.         |
| Learning experience       | 6      | 7   | 365-day ceiling, 10 new a day, face reset on return.                                                     |
| Progress reporting        | 5      | 7   | Denominators everywhere and honest empty copy; still a stack of big figures.                             |
| Cross-platform            | 4      | 6   | Holds at five phone sizes with a desktop rail; no device evidence.                                       |
| Long-term usability       | 5      | 7   | Stop reviewing, backup reminder.                                                                         |
| Emotional durability      | 6      | 7   | Completion is quiet and asks for nothing.                                                                |

## What still needs work

### Important

1. **Rating words.** *(rendered)*
   - In Portuguese, Spanish and French the middle button's caption repeats its label: "Lembrei / Lembrei", "Recordé / Recordé", "Retenu / Retenu". A screen reader would say "Lembrei — Lembrei".
   - Each language mixes framings: "De novo" says what the scheduler will do, "Lembrei" says what happened.
   - English differs from the other three ("Good" against "Lembrei").
   - Fix: pick one framing for all four languages, and never caption a label with itself.
2. **How a day ends.** *(documents)*
   - v7 rejects learn-ahead and adds a "Caught up for now" state. That is a defensible choice.
   - The consequence: after any miss in the last ten minutes, "Done for today" cannot be reached without waiting or coming back.
   - The count also fills on a card's first rating, so the bar can be full while cards keep arriving.
   - Fix: on "Caught up for now", offer "3 are due in 8 min · Review them now". The learner chooses, so nothing is manufactured.
3. **Desktop composition.** *(rendered)*
   - At 1440×900 the ratings sit at y 832, about 420 px below the end of the content.
   - They are centred under a left-aligned column.
   - Fix: bound the block's height and put the ratings directly under the content, on its left edge.
4. **The content edge.** *(rendered)*
   - Scrolled content is sliced mid-line at the action row, with no separator or cue.
   - At 320×568 on an ordinary card, "Traduction et usage" is cut in half.
   - Fix: a 1 px rule that appears when the region can scroll.
5. **Workload copy in Settings.** *(rendered)*
   - "Actual workload depends on memory and scheduling." says nothing. Show a real forecast or remove the line.
   - "Maximum interval (days)" offers "36500". Label it in words.
6. **Leftover contradictions.** *(documents, rendered)*
   - Spec §5 still says "label Personal only"; §3 says "Private" or "With editor".
   - The reference labels a new capture "With editor" while its toast says "Saved on this device"; the spec forbids claiming submission before it is confirmed.

### Small defects, all rendered

- The document is 1 px taller than the viewport (the live region sits at y 844) and scrolled by 1 px during use, shifting the whole frame. Move the live region inside the shell.
- On Settings and details, the page title is right-aligned at the far edge, away from Back.
- "Add" uses the accent colour, as does the current tab, so two tab items look selected.
- Empty Progress shows three 28 px zeros and a dashed line made of zero-height bars.
- Populated Progress is still five 28 px figures. Its captions are dot-joined fragments, the answer distribution is given to one decimal, and the charts have no labels.
- Settings uses full-width dropdowns for choices of two or three options and runs to 1,704 px. Palette names are not localized.
- The save toast floats over list content, and there is no "Add details" path from it.
- The source is shown as a raw URL.
- The Library sorts by the article, so "a foregone conclusion" comes first.
- Disabled Undo still uses 48% opacity.

## Where the kit chose differently from my review

- **Period selector kept**, with knowledge moved above it. Accepted; the flaw I raised is gone.
- **All four languages before publication.** Your call. The cost stands: a captured word waits on four translations.
- **Again / Good / Easy kept in English.** Acceptable, once item 1 is fixed.
- **Plan capped at 100, 10 new a day, 85% retention offered.** All reasonable starting values.

## Next

1. Fix items 1, 4, 5 and 6 in the spec and the reference; each is a small edit.
2. Decide items 2 and 3 with the app in hand.
3. Build the vertical slice, install it on a phone, and run the checks the kit already lists in ACCEPTANCE.md under "Fable follow-up".

I changed nothing in the kit. I worked on an extracted copy served locally, and that server is stopped.