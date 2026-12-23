# Design

## Mockups (authority for layout and copy, decision 0003)

| Pages | Screens | Files |
| --- | --- | --- |
| 1, 2 | Sign in with Google first, the email way in, one-time code | `mockups/day/01-sign-in.png`, `01-email-sign-in.png`, `02-one-time-code.png` |
| 3, 5 to 7 | Question, answer, left swipe (Missed it), hide confirmation | `mockups/day/03`, `05` to `07` |
| 8 to 11 | Library, hidden expression, add expression, Progress | `mockups/day/08` to `11` |
| 12 to 15 | Settings, pronunciation, offline downloads, account and backup | `mockups/day/12` to `15` |
| 19 to 21 | Listen: its list, the wait, the meaning | `mockups/day/19-listen.png`, `20-listen-player.png`, `21-listen-meaning.png` |
| 25 | Progress as one long page: target, time and days studied, the new-cards suggestion, Coming up, Hardest for you | `mockups/day/25-progress-whole.png` |
| 26 | The invitation code way in, where an administrator relays codes | `mockups/day/26-invitation-code.png` |
| 27 to 31 | The welcome (in Safari on an iPhone, and elsewhere), the gesture demonstration on the first card: the hand turning the front, and pulling the back toward Knew it. Number 29, Your way, was removed by [0538](../decisions/0538-study-starts-right-after-sign-in.md) | `mockups/day/27-welcome-iphone-safari.png`, `28-welcome.png`, `30-gesture-demo.png`, `31-gesture-demo-swipe.png` |
| 32 to 36 | The tab bar on Study, Listen, Library, Progress and Settings | `mockups/day/32-study-tabs.png`, `33-listen-tabs.png`, `34-library-tabs.png`, `35-progress-tabs.png`, `36-settings-tabs.png` |
| 37 | The launch image an iPhone shows while Fluent opens from the Home Screen | `mockups/day/37-launch.png` |

Mockups 03, 05 and 06 come from ChatGPT's handoff of 13 December 2026 and show the two-grade card
([0052](../decisions/0052-two-grade-card-as-built.md)); mockup 04, the old gesture guide, is gone. Since
[0059](../decisions/0059-card-turns-both-ways.md) the owner's own choices decide the study card instead: the
ratings, Mastered and Hide card on both faces, no expression heading on the back, and an up swipe. Renders
03 to 06 show it (04 is the card mid-swipe up); for those screens the mockups only give the type, colours and
spacing. The PDF
(`mockups/fluent-mobile-day.pdf`), the comparison sheets (`mockups/sheets/`) and the only Night mockup
(`mockups/night/study-night.png`) predate that change and still show the Review button and four swipes: for the
study card, the Day PNGs win, and Night takes its colours from the tokens. Values shown in mockups (email,
counts, sizes, dates) are illustrative.

The Listen mockups come from the ChatGPT handoff (12 December 2026); its player is "option 2", which shows a large
dial and two times. The app follows the handoff's refinements of it instead: the same left-aligned expression as
Study, a compact 44 pt ring beside "Meaning in 7s", the countdown as the only time on screen, no waveform
([0051](../decisions/0051-listen-plays-one-recording.md)). Since [0521](../decisions/0521-listen-time-in-the-top-bar.md) the player's top bar holds a slim time bar, as Study's holds its plan, in place of the title and the position line. Since [0533](../decisions/0533-listen-opens-on-the-player.md) Listen opens on
the player, so mockups 19 and 33, which show a first screen with the choices, give only its type, colours and spacing.
Renders 18 to 24 show Listen locked, ready before its first Play, playing, revealed, its list with the expressions played
in this pass, reopened where it stopped with Start from the beginning, and its settings with Play when opened and Shuffle,
which the mockups predate ([0099](../decisions/0099-listen-plays-missed-expressions-then-the-whole-catalog.md)), for a second learner whose misses are on the cards with test
recordings (the Worker must run with `--audio-fixtures`).

[The count as a swipe lands](reviews/0342) keeps its original animation
([0342](../decisions/0342-steady-counters.md)).

[Checking for updates](reviews/0341) keeps the version visible
([0341](../decisions/0341-update-result.md)).

[Daily choices and language](reviews/0340) extend the shared Settings list
([0340](../decisions/0340-daily-choices.md)).

[Member invitations](reviews/0339) show the selected code
([0339](../decisions/0339-recognise-an-invitation.md)).

[The Swipe guide and the demo](reviews/0338) update mockup 16
([0338](../decisions/0338-show-gestures.md)).

[Pronunciation and the English sample](reviews/0337) update mockup 13
([0337](../decisions/0337-pronunciation-preview.md)).

[Offline downloads](reviews/0336) updates mockup 14
([0336](../decisions/0336-download-progress.md)).

[Account and the backup file](reviews/0335) updates mockup 15
([0335](../decisions/0335-saving-controls.md)).

[Reading and editing expressions](reviews/0334) updates mockups 09 and 10
([0334](../decisions/0334-library-expression.md)).

[The end of a round](reviews/0333) and the actions around it
([0333](../decisions/0333-after-the-last-card.md)).

[The first study plan](reviews/0332) updated mockup 29 ([0332](../decisions/0332-first-study-plan.md)); the screen
ended with [0538](../decisions/0538-study-starts-right-after-sign-in.md), and mockup 29 with it. The review stays as
the record.

[Sign-in at 390 points](reviews/0331) updates mockups 01 and 02
([0331](../decisions/0331-sign-in-choices.md)).

[The five tabs at 390 points](reviews/0330) update mockups 32 to 36
([0330](../decisions/0330-tab-names.md)).

[Settings at 390 points](reviews/0329) updates mockups 12 and 36
([0329](../decisions/0329-settings-identity.md)).

[Library at 390 points](reviews/0328) updates mockups 08 and 34
([0328](../decisions/0328-library-reading.md)).

[Progress at 390 points](reviews/0327) updates mockups 11, 25 and 35
([0327](../decisions/0327-progress-week.md)).

[Listen at 390 points](reviews/0325) shows the list, player and return screens of
[0325](../decisions/0325-ready-to-listen.md), before they became one player (0533). Settings keeps the longer explanations.

Settings › Account & data (named Account & backup in the mockup) has a section, Save progress to the cloud, for the progress kept in the account (decision 0114), added after the
mockups: it takes the type, rows, switch and buttons of the rest of the screen, and its first line (the name) is one
string, `accountProgress`. It has no mockup.

Mockups 01-sign-in and 26 replace the email-first sign-in
([0076](../decisions/0076-sign-in-says-where-the-code-comes-from.md)): they were drawn on the real app in Portuguese
and approved on 13 December 2026 with the rest of the first-open screens
([0075](../decisions/0075-first-open-like-a-finished-app.md)). The older `01-email-sign-in.png` still gives the layout
of the email screen, now titled "Sign in with email" and reached from Sign in. Render 26 shows the production wording,
with the sign-in options changed to relayed codes on their way to the page.

[The current study card](reviews/0324) updates mockups 03 and 05 ([0324](../decisions/0324-reading-the-card.md)).
Keep the two faces and the round total clear of Undo, with the definition first on the back.
Place Usage below the example when the catalog has a note
([0458](../decisions/0458-usage-on-the-answer.md)). Let it share the row with Translate
when both labels fit, including the longer label for hiding a translation.

[The current Welcome](reviews/0323) updates mockups 27 and 28 ([0323](../decisions/0323-first-expression.md)).
The title and introduction lead to the sample, the only raised surface here. Its aligned layers
sit below the example. The play circle and waveform form one button here and on Study.

Mockups 27 to 31 are the first-open screens of [0079](../decisions/0079-a-welcome-your-way-and-a-guided-first-card.md),
drawn in Portuguese and approved on 13 December 2026. Mockups 30 and 31 are the gesture demonstration of
[0290](../decisions/0290-a-hand-shows-the-gestures-on-the-first-card.md), which replaced the tips: drawn from the
real app in English (the Day render, held still) after Jean chose the one-time tour and the hand as an outline in the
accent blue on 18 December 2026.

Since [0542](../decisions/0542-one-quiet-label-and-one-sheet-title.md), [0543](../decisions/0543-one-way-to-close-a-sheet.md)
and [0544](../decisions/0544-the-tab-bar-floats.md) the group labels, sheet titles, the way a sheet closes and the tab bar
look different from mockups 07, 11 to 15, 25 and 32 to 36: where they differ, the decisions win until the owner's Mac
renders them again (0421).

Mockups 32 to 36 are the tab bar of [0084](../decisions/0084-tabs-at-the-bottom.md) on each tab's first screen,
drawn in Portuguese on the real app and approved on 13 December 2026. Renders 32 to 36 show the same screens in
Portuguese; the other renders show the bar in English. Where a mockup from before 0084 (03, 08, 11, 12, 19) has a
Library or Back button at the top left or no tabs, mockups 32 to 36 win. Mockups 12 and 36 still show a Coin
animations switch, which [0100](../decisions/0100-the-face-flies-up.md) took away and [0127](../decisions/0127-the-card-turns-like-a-coin-again.md) keeps away: for that list, renders 12 and 36
win.

Mockup 37 is the launch image of [0087](../decisions/0087-an-iphone-launch-image.md), drawn and approved on 13
December 2026. Render 37 is the picture the release links for a 390 x 844 pt iPhone, in Day and Night.

Mockup 25 extends mockup 11 with what [0065](../decisions/0065-progress-shows-the-learner-their-own-use.md) adds.
It was drawn on the real screen and approved on 13 December 2026; render 25 shows the whole page at once.

Built without a mockup, in the same language: Settings › Swipe guide ([0052](../decisions/0052-two-grade-card-as-built.md)),
the one-time note about two ratings, the usage statistics switch (0011), the Support Fluent line and sheet (0013),
the Home Screen steps for Android and Copy link (0088), the backup offer on All done (0089) and Progress before the
first rating (0090), which follows Listen's locked screen (mockup 18), and Translation assistance (0118): its switch
on Explanations follows the switch rows of Settings (render 39), and the back of a card translated in place keeps the
answer face's layout (render 40), and passkeys ([0534](../decisions/0534-passkeys-for-learners.md)): the list follows
the rows of Settings (render 41) and Sign in keeps its layout, with one more button (render 42). The question after a sign-in
([0537](../decisions/0537-face-id-asked-once-after-signing-in.md)) is the same sheet as every other question (render 43). The install manifest's screenshots (0091) are
Day renders 03, 05, 19 and 11, written by `npm run render:screens`.
The admin has no mockup either: it uses the learner's tokens and type one step denser, in panels, rows and tables
that share one left edge ([0062](../decisions/0062-the-admin-looks-like-fluent.md)).

## Night

Derived from the Day screens with the token mapping in decision 0003 and `packages/shared/src/tokens.css`.

## Renders

`npm run render:screens` (local Worker running with `npm run dev -- --audio-fixtures`) signs in, writes a month of study history like the mockups show
(480 cards, today's plan 6 of 20, 72 reviews in 7 days, 45 of 50 scheduled recalls) and captures every screen in
Day and Night into `rendered/day/` and `rendered/night/`, with two overviews and `rendered/compare/NN-*.png`,
which puts each mockup beside its Day and Night render. Look at the comparison sheets when reviewing a visual
change. Render on a Mac: Chromium there uses SF Pro, as an iPhone does, while Chromium on Linux falls back to Inter,
which sets wider and wraps lines elsewhere ([0421](../decisions/0421-render-on-a-mac.md)).

`npm run render:link-preview` draws four versions of the shared image from Fluent’s mark, colours, type and
localized copy ([0211](../decisions/0211-share-fluent.md)). The image names the level and who it is for,
even in a chat that hides the description. Run it after a change to this copy or the design and commit the
four `apps/learner/src/assets/link-preview.*.png` files. No local server or account is needed.

## Typography

- One family: the system font on Apple devices (SF Pro, with its optical sizes), and the bundled Inter Variable
  with its optical size axis everywhere else (`packages/shared/src/fonts/`, Latin, 73 KB, SIL Open Font License).
- Use the shared sizes and tracking in `tokens.css` ([0313](../decisions/0313-one-type-scale.md)).
  At the standard setting a note is 17 pt, reading text and controls are 20 pt, the bar's title is 24 pt, a sheet's
  title is 28 pt, the label over a group of rows is 17 pt semibold in the secondary ink
  ([0542](../decisions/0542-one-quiet-label-and-one-sheet-title.md)) and a screen title is 34 to 40 pt. An expression can reach 60 pt. Use regular for reading,
  semibold for controls and bold for titles and key figures. The Google label keeps its brand style.
  [Day samples](type-day.png) and [Night samples](type-night.png) show the measured styles at 390 pt
  before and after 0313, with identical words in each column.
- Each role has one class in `apps/learner/src/styles/base.css`: `.screen-title`, `.screen-lead`, `.group-title`,
  `.numeral`, `.playable` (reading text with its play button), `.sheet-title`, `.empty-title`, `.caption`,
  `.sheet-body`, `.field-label` and `.screen-intro` (a screen with no top bar starts lower). A screen adds only margins to them (and the size of a
  `.numeral`). These names are global: a screen's own class must never reuse one, or it picks up the role's style.
- Give repeated sections 28 pt before the heading and 12 pt to the first paragraph. Both `.sheet-body` and
  `.caption` are 17 pt with 1.45 line spacing, on a screen and in a sheet alike. The container sets one start edge for titles, paragraphs and rows.
  A switch sits beside its label. A note uses the whole row below, including the space under the switch.
  Keep a short centred block such as Support centred throughout. See [0271](../decisions/0271-reading-column.md).
- One space under a label (`--label-gap`, 8 pt) and one height for a button (`--button-height`, 60 pt, with 10 pt between
  icon and words), whether the button is filled or quiet ([0591](../decisions/0591-one-empty-state-one-button-height-one-gap.md)).
- "Nothing here yet" is one design, `.empty-state`: the round mark, a headline of the bar's 24 pt (`.empty-title`, never larger
  than the screen's title, and left out where there is nothing to name), a 17 pt note, then a link under it for an action that
  stays on the screen or a button at the foot for one that goes to another tab. The end of a round and a report's "Thank you"
  are arrivals and keep their 34 pt.
- Admin's sections that open and close have the learner's chevron, drawn in `admin.css`, never the browser's triangle.
- Balance headings and short labels. Keep a paragraph’s last word with its neighbours when possible.
- Text is never cut off ([0048](../decisions/0048-text-fits-instead-of-being-cut.md)). A top bar title or a
  segmented label that does not fit gets smaller (`packages/shared/src/fit-text.ts`), then wraps; an ellipsis is the last resort.
  Library rows show the whole expression and the whole meaning, as many lines as they take, and a row is as tall as
  its text ([0103](../decisions/0103-library-rows-show-whole-names-and-meanings.md)); so do the rows of Hardest for
  you on Progress ([0104](../decisions/0104-progress-charts-line-up.md)).
- The words of a wide button that can run long (`components/ButtonLabel.svelte`) get smaller, down to 80%, before
  they take two balanced lines. A wide button keeps 20 pt clear of its sides, and its icon keeps its size
  ([0058](../decisions/0058-text-fits-small-phones-in-every-language.md)).
- A scrolling area whose content runs past its bottom edge fades its last visible line (`.fade-end`, measured by
  `lib/overflow.ts`), and a foot of buttons under it shows its top edge, which shows even when the cut falls between
  two blocks. Empty space alone never fades.
- Words stay whole everywhere, in the learner and the admin
  ([0060](../decisions/0060-words-stay-whole.md), [0159](../decisions/0159-whole-compounds.md)). A word or hyphenated compound that does not fit
  moves to the next line, no hyphen is ever added, and only a word wider than a whole line breaks. An expression set
  large is `ExpressionTitle.svelte` (study card, Listen, its own page): a word too long for the line makes the whole
  expression smaller, down to the larger of 30% and the secondary text size, before it breaks.
- A row's value sits beside its label while both fit and moves under the label when they do not (`.pair`), as iOS
  does with larger text. A number keeps its unit on the same line, facts are joined by
  " · " with a space that does not break before the dot (`joinMeta`), and an email address breaks only after its @
  (`EmailAddress.svelte`). French copy has a no-break space before : ; ? ! » and after «.
- An icon beside text sits in the middle of the text's line; the element holding it is a grid, never an inline
  line of text.
- The play triangle centres in its circle by its weight, not its box: the icon is drawn that way, and no button
  nudges it ([0097](../decisions/0097-the-play-triangle-centres-by-its-weight.md)).
- Published text is shown with typographic apostrophes, quotes and ellipses (`packages/shared/src/typeset.ts`, applied when
  content loads); search folds them back, so a straight apostrophe still finds a curly one.
- Numbers that change in place (counts, percentages, sizes) use tabular figures.

## Rules

- Pale page around one white surface with 28 pt corners, 8 pt outside insets and 24 pt inner margins (20 pt on a
  phone narrower than 360 pt); a faint shadow lifts it in Day, none in Night.
- Rows in a list are separated by hairlines, including the last row of a group.
- Large tight expression, graphite text, one indigo accent for actions, playback and selection. Colours come only
  from the tokens.
- The card turns over like a coin in 380 ms: the face being left turns away to edge-on, then the other face
  turns in; the buttons at the foot stay where they were, the same on both faces
  ([0021](../decisions/0021-card-turns-over.md), [0059](../decisions/0059-card-turns-both-ways.md),
  [0127](../decisions/0127-the-card-turns-like-a-coin-again.md)). As it turns, the card moves back by as much as its near edge comes forward, so it never grows past its place. Missed it and
  Knew it are pale indigo buttons with an arrow toward their swipe; Mastered (arrow up) is a line of indigo
  text above them and Hide card (arrow down) a quieter line below them, both centred on the card, where their swipes
  go ([0095](../decisions/0095-hide-card-reads-like-the-other-gestures.md), [0130](../decisions/0130-the-four-swipes-are-the-learners-to-assign.md)).
  The two side arrows stay with their names ([0318](../decisions/0318-keep-the-side-arrows.md)).
  When a card scrolls, hide only the up and down arrows ([0176](../decisions/0176-available-swipe-hints.md)).
- Keep the [tab bar](../decisions/0084-tabs-at-the-bottom.md), a floating pill since 0544, outside the card. No confetti or streaks.
- Motion uses transform and opacity only, follows the finger, and respects Reduce Motion. Pushes slide in from
  the right over 360 ms; a rated card slides away the way its swipe goes and the next one rises in
  ([0072](../decisions/0072-swipes-slide-away.md)); Reduce Motion fades instead.
- Touch targets are at least 44 by 44 pt. Every screen works at 320 pt wide and with larger text.
