# Fluent product requirements

Fluent is a phone app for adults who already speak English well and want the advanced
expressions, idioms and phrasal verbs that make them sound fluent. One card at a time, the learner recalls an
expression, turns the card to its meaning and example, hears them, and rates the recall with a swipe. Spaced repetition
brings each card back just before it would be forgotten.

This document says what Fluent does today and the bar it must meet. Choices made while building are in
[decisions](../decisions/README.md); the screens are in the [mockups](../design/README.md).

## Audience and scope

- **Learners**: adults who speak English well but not as their first language, usually executives and
  professionals in senior roles who use English at work ([0120](../decisions/0120-who-fluent-is-for.md)); mostly
  Portuguese, Spanish or French speakers, on an iPhone or Android phone. New accounts follow the site's sign-up setting
  (Open, By invitation or Paused). An existing active member can still sign in.
  The learner app is phone-only and installs to the home screen.
- **Administrators**: control sign-up, block or invite people, relay sign-in codes, review shared expressions,
  inspect releases, roll back a release and read usage statistics, from `/admin` on a phone or a computer.
- **One Worker per site.** Learner at `/`, Admin at `/admin` and API at `/api/v1` share the same origin
  ([0001](../decisions/0001-one-worker-at-one-address.md)).

## Terms

| Term | Meaning |
| --- | --- |
| Card | One sense of an English expression in the catalog, with a stable ID |
| Personal expression | An expression the learner added; Private is never sent to the editor, shared goes to the editor |
| Rating | Missed it, Knew it or Mastered, given on either face ([0030](../decisions/0030-two-grade-study-card.md), [0059](../decisions/0059-card-turns-both-ways.md)) |
| Hide | Removes a card from study without a rating; reversible in Library |
| Daily plan | The cards set for today: due cards first, then new ones |
| Swipe layout | Which of Missed it, Knew it, Mastered and Hide card each of the four swipes gives, on both faces |
| Release | An immutable app and content snapshot identified by `releaseId`. A generation orders changes to the active release, including rollbacks |
| Usage statistics | Daily counts, timings and error counts a phone uploads about once a day |

## First open ([0079](../decisions/0079-a-welcome-your-way-and-a-guided-first-card.md))

- **Welcome.** Someone with no account on this phone opens on a welcome: what Fluent does, in one title and one
  line, with a card to try (tap to see its meaning and back; its play button plays a bundled English recording, 0092)
  and Get started. In a browser tab on an iPhone it recommends Add to Home Screen first, with Continue in Safari (or
  Continue in the browser) as the second, quieter choice, which goes straight to Sign in: the recommendation is made
  once, with no second warning ([0539](../decisions/0539-the-welcome-recommends-once.md)). A learner who signed out
  opens on Sign in, not on the welcome.
- **No questions before the first card** ([0538](../decisions/0538-study-starts-right-after-sign-in.md)). The first
  sign-in on this phone opens the first card at once, with 10 new cards a day; Settings › Study changes it later.
  Meanings stay in English. In an English interface, on a phone that lists Portuguese or Spanish, the end of the first
  round says once, with a link to Settings, where Translation assistance is (0118); the other interfaces show
  Translate on every card's back.
- **Gesture demonstration** ([0290](../decisions/0290-a-hand-shows-the-gestures-on-the-first-card.md)). Instead of
  a tour or tips, on the phone's first card a hand drawn like the app's icons pulls the card toward each swipe, on its
  front, so the card names what it does (Knew it, Missed it, Mastered, Hide card, in the learner's swipe layout; only
  the sideways ones while the text scrolls), then taps it so it turns and taps it back to its front
  ([0541](../decisions/0541-the-hand-shows-the-front-and-the-first-tap-turns.md)). It acts on nothing, takes about
  ten seconds, and plays once on a phone. A touch anywhere, a key or Skip (where ⋯ stands) stops it at once; a tap
  on the card itself also turns it, so the first touch is never spent.
  Show the gestures, in the study menu and in the Swipe guide, plays it again. With Reduce Motion nothing travels:
  the touch shows and each name fades in and out where it is.

## Sign-in

An [invitation](invitations.md) can start the join flow from a link, QR code or twelve digits.
The fragment stays out of the initial HTTP request. The app sends the code for validation and
explains who will see the joining address. A seat is taken only when a new account is created.
An existing member signs in without taking one. The invitation includes no learning history.

- Where configured, Continue with Google leads. A verified address opens the same account
  as email sign-in. Both routes check admission when creating an account. In relay mode a
  code goes only to an existing address through an administrator. The wire value `invite`
  means relay. The separate choice `invitations` requires a member or Admin invitation for
  a new account. Google follows the site's chosen setting (0212).
- Email sign-in uses a six-digit code. Fluent stays on the code screen while the learner
  checks mail (0221); on Android an address on Gmail, Outlook, Yahoo Mail or Proton Mail also gets a button that
  opens that mail app, never a website (0492). Paste a whole line or use AutoFill. Keep all digits visible at large
  text sizes and the field above the keyboard. A connection failure allows another attempt
  without retyping (0153, 0210). A field the browser filled keeps its colours in Day and Night (0522).
- The configured human check, per-browser, address and network limits, and a daily cap on
  codes for new addresses protect delivery. A failed check refuses the request. If the check
  service is unavailable, existing accounts can still request codes. An optional pace limits
  new accounts separately (0243).
- Resend delivers the message in the sign-in language. Another request is normally available
  in one minute, or two during High load. A queued request keeps its place. A pending code
  cannot sign in. Its ten minutes start when Resend accepts the message, immediately for
  relay and local codes. Each guess spends one of five attempts on each live code. The latest
  two can work and one success closes both (0240).
- A passkey is an extra way in ([0534](../decisions/0534-passkeys-for-learners.md)). A signed-in learner makes one in
  Settings, Account & data, Passkeys, sees where each is kept and removes any after a question. Making or removing one
  needs a sign-in from the last ten minutes, and Fluent comes back to the screen after it. After signing in with Google
  or a code, with the first card already on screen, Fluent asks once per phone whether to turn one on: Face ID or Touch ID
  by name on an iPhone ([0537](../decisions/0537-face-id-asked-once-after-signing-in.md)). On a phone where one was
  turned on or used it leads Sign in. Elsewhere Sign in says nothing about it. The phone's dialog opens only on a tap,
  and closing it leaves the other ways as they were. Removing a key ends the other
  sessions it opened. It never opens Admin, which has passkeys of its own (Admin console).
- Sessions expire after 180 days without use. The server renews on hourly use and the app
  checks daily after launch. Blocking closes sessions and prevents sign-in. An expired session
  leaves local study and public releases available. Sign in again for account services. The
  [release specification](../architecture/cache-offline-release-spec.md) covers cached audio
  and the short access window for new recording requests.

## Getting around ([0084](../decisions/0084-tabs-at-the-bottom.md))

- Five tabs at the bottom, each an icon with its name: Study, Listen (once the release has Listen recordings),
  Library, Progress and Settings. They show on each tab's first screen and the screens under it, and not while
  signed out, on the first study plan or on Add expression. The bar is a pill floating above the home indicator
  ([0544](../decisions/0544-the-tab-bar-floats.md)); the tab on show is in the accent colour, with a filled icon, in a
  soft pill.
- Study is always at the foot of the history: another tab opens just above it, in place of the tab that was there,
  so Back (Android's too) leads home in one step. The tab on show returns to its first screen; tapped there, it
  scrolls to the top. A tab's first screen has no Back button and no edge swipe back.
- Study's ⋯ menu keeps only what acts on the card: Show the gestures and Undo.
- A sheet that informs closes with the ✕ in its corner, one that asks has its answers and a plain Cancel, and the
  label over a group of rows is quiet ([0542](../decisions/0542-one-quiet-label-and-one-sheet-title.md),
  [0543](../decisions/0543-one-way-to-close-a-sheet.md)).

## Study

1. **Question face.** The expression, a play button for its pronunciation and the day’s progress above the card. A tap on the card, Space or Enter turns the card over to its answer face, and another tap turns
   it back ([0021](../decisions/0021-card-turns-over.md), [0059](../decisions/0059-card-turns-both-ways.md)). For
   the keyboard and screen readers a Show meaning button (Show expression on the back) does the same.
2. **Answer face.** The meaning (with its own play button), an English example with the expression in bold
   (with a play button) and Translate, in the learner's own language (none without one,
   [0093](../decisions/0093-translate-follows-the-browsers-language.md)). In English, Translate shows only with
   Translation assistance on, and a tap shows the meaning and example in Portuguese or Spanish in place of the
   English, and back; every card starts in English, and nothing on the card moves
   ([0118](../decisions/0118-translation-assistance-in-english.md)). It does not repeat the expression as a heading, so the meaning and example
   have the room; a screen reader still hears the expression first.
   When the catalog has a usage note, Usage opens it below the example in a sheet
   ([0458](../decisions/0458-usage-on-the-answer.md)). Closing it keeps the same answer
   and translation. It works offline and never shows a personal expression’s private note.
3. **Rate, from either face.** Both faces end with the actions where their swipes go: the action of up as a line of text above,
   the actions of left and right as two buttons side by side, and the action of down as a line of text below, as the swipe layout places them (by default Missed it, Knew it, Mastered and Hide card), each with its arrow while the swipe works. When the face scrolls, up and down keep their buttons without arrows
   and the gesture demonstration shows only the sideways swipes ([0176](../decisions/0176-available-swipe-hints.md)). A button, a swipe or a key rates the card in one
   local transaction, the card slides away to its side, the next card rises in, and a toast offers Undo for five
   seconds. Keys: Space or Enter turns the card, 1 Missed it, 2 Knew it, 3 Mastered, H hides, Z undoes,
   T shows or hides the translation on the back.
   Missed it rates from the front too, by swipe, button or key, as the other ratings do
   ([0096](../decisions/0096-missed-it-rates-from-the-front.md)); a tap turns the card first for the meaning.
   When enabled, the result travels to the counter. During the flight the notice shows only
   Undo. Without the flight the notice includes the result. A screen reader hears both (0165).
4. **Hide.** Use Hide card, its assigned swipe or H on either face.
   It asks first unless the learner chose "Don't ask me again", an answer that follows the account to their other
   phones ([0550](../decisions/0550-hide-question-follows-the-account.md)), and Undo restores the card.
5. **End of a session.** The app tells apart a finished plan ("All done for today", with the next review time)
   and an empty plan. A round ends with a summary of today's answers, Learn 10 more and See your progress; with
   missed cards left it says "Round complete" and offers to review them ([0370](../decisions/0370-round-summary.md)).
   The next lesson is the one filled button there (Learn 10 more, or Review missed when cards wait); an offer below
   it is a quiet button ([0540](../decisions/0540-the-next-lesson-is-the-loudest-button.md)). It never stops to wait for a learning step
   ([0057](../decisions/0057-studying-never-stops-to-wait.md)). All done offers Learn 10 more for a learner who
   wants more: new cards then come in rounds of 10 on their own while the next days have room for their reviews
   ([0110](../decisions/0110-new-cards-go-on-while-the-next-days-have-room.md)). It makes at most one offer per
   visit, never a reminder ([0112](../decisions/0112-reminders-only-when-asked.md)): after 14 study days without
   one a backup, or, once per phone after a strong day, an invitation to share Fluent
   ([0044](../decisions/0044-share-fluent.md)). In invitation mode this offer needs an available invitation.

A failed save keeps the card on screen and says so. A rating never appears under the learner's finger before the
card has settled, and a tap that turns the card cannot become a rating.

## Gestures ([0030](../decisions/0030-two-grade-study-card.md), [0059](../decisions/0059-card-turns-both-ways.md), [0070](../decisions/0070-a-round-then-the-missed-cards.md), [0072](../decisions/0072-swipes-slide-away.md), [0130](../decisions/0130-the-four-swipes-are-the-learners-to-assign.md))

| Default | Either face | FSRS grade |
| --- | --- | --- |
| Tap | Turns the card over, front to back and back to front | none |
| Left | Missed it | 1 (Again) |
| Right | Knew it | 3 (Good) |
| Up | Mastered: the card comes back much later | 4 (Easy) |
| Down | Hide card, asking first as its button does | none |

Up and down act only while the face's text fits the card; when it needs to scroll, up and down are the text's and
the buttons of their actions act (by default Mastered and Hide card). A swipe never turns the card: Missed it rates from the front as from
the back ([0096](../decisions/0096-missed-it-rates-from-the-front.md)).

- The card follows the finger, flat on the screen, tilting a little sideways as a card held in the hand does (dragged
  up, it slows near the top of the screen, so its label stays in sight).
  Spare space below Play gives way before a long front scrolls ([0424](../decisions/0424-give-space-back-to-the-swipe.md)).
  On a valid release the card slides away at the finger's speed. The next card rises beneath it as soon as
  the rating is saved on the phone ([0423](../decisions/0423-study-in-layers.md)), opaque, from the blank card whose
  edge shows under the card at rest; the leaving card keeps its label until it is gone
  ([0470](../decisions/0470-the-card-moves-itself-and-comes-up-from-the-stack.md)). A failed save brings back
  the same face. A button or key sends it the way its swipe goes. Undo slides the card back in
  from where it left. Only a turn between the faces (a tap, Space or Enter) turns like a coin, and the welcome's card
  to try turns the same way (decision 0127). A short, reversed or
  interrupted drag returns to rest without recording anything. On Android and on
  iPhone (iOS 18 or later) a light haptic tick marks the point where releasing acts.
- No Coin animations switch (decisions 0100 and 0127). Reduce Motion fades every motion of the card where it is.
  Only transform and opacity move.
- A drag can start anywhere on either face, including Play, Translate, Usage and the four action buttons.
  A button acts on release if the finger stayed within tap range. Moving away and back cancels the tap.
  When the text needs to scroll, vertical drags still scroll it ([0464](../decisions/0464-drag-from-card-buttons.md)).
- **Hints.** The gesture demonstration (see First open) takes the place of the one-line hints.
- **Swipe layout.** Settings › Study › Swipe guide explains the four swipes and lets the learner choose the action of each:
  choosing one that another swipe has swaps the two, so every action keeps a swipe ([0130](../decisions/0130-the-four-swipes-are-the-learners-to-assign.md)).
  The guide previews both assignments before a swap. The buttons follow the swipes. Keyboard keys belong to actions and never move. The layout stays on the phone.
- **Back.** In the installed iPhone app, a drag from the left edge pulls the screen back and reveals the
  previous one, as in native apps. Android uses its system back gesture.

## Scheduling

- FSRS-6 through `ts-fsrs` on the phone: 90% desired retention, 365-day maximum interval, one learning step and
  one relearning step, both of 10 minutes ([0057](../decisions/0057-studying-never-stops-to-wait.md)). Knew it on a
  new card finishes it for today. Settings › Study offers 85, 90 or 95% and 180, 365 or 36,500
  days. The last choice reads 100 years. A higher retention target means more reviews.
- Daily plan: due cards first, then new cards up to the daily limit (10 by default; 0 to 30), capped at 100
  distinct cards. Personal expressions with a meaning come before catalog cards. Catalog cards come at the learner's
  level ([0082](../decisions/0082-new-cards-at-the-learners-level.md)): an Elo (1PL IRT) rating that starts at the
  top and moves only with each card's first answer (10 general cards place the learner) chooses a difficulty band
  for each new card from the chosen topics; General is always one of them
  ([0451](../decisions/0451-general-topic-always-on.md)). Basic expressions are a fourth choice in Topics and start off; with it off, no new
  Basic card comes, in the plan or in extra rounds ([0485](../decisions/0485-basic-is-a-topic-that-starts-off.md)).
  Existing reviews stay.
  Within a band, cards come in the learner's own shuffled order: the same on every visit and device, each card once,
  priority 1 before priority 2, never two of one category in a row while another can go between
  ([0070](../decisions/0070-a-round-then-the-missed-cards.md)). Reviews follow FSRS alone.
  Learn 10 more is available whenever unhidden new cards remain, even with no local plan or a goal of zero.
  Extra rounds use other topics if the chosen ones run out. A busy review week pauses automatic rounds only.
  The learner can always ask for another round ([0148](../decisions/0148-extra-rounds.md)).
  A plan made again during the day (after a setting changes) keeps the cards already answered.
- A round first: every card of the day comes once before a card missed today comes back. A missed card then comes
  back only when the learner taps Review on the round's summary, each once, the oldest miss first, at most 3 times a
  day; still missed, it comes back the next day ([0370](../decisions/0370-round-summary.md)). Studying never
  stops to wait ([0057](../decisions/0057-studying-never-stops-to-wait.md)): ratings given before a step is due are
  marked early and left out of scheduled recall.
- The header counts distinct cards answered today against the day’s plan. A miss counts. A repeat
  or a hide adds nothing. A check and a full line show that the plan is complete. The count keeps
  growing through extra rounds. Tap the header for all four answer totals and missed cards due back.
  When the result flies, the number changes once on arrival. With Reduce Motion or feedback off,
  it changes when saved ([0426](../decisions/0426-todays-cards.md)).
- After 2 minutes in the background, a revealed card returns to its question face.

## Library and personal expressions

- Alphabetical list of every card (ignoring accents, case and a leading "a", "an" or "the") with All, Mine and
  Hidden filters. If all cards are hidden, All leads to Hidden. Personal expressions without a
  meaning explain how to make them available for study ([0328](../decisions/0328-library-reading.md)).
  Each row shows the whole expression and the whole meaning
  ([0103](../decisions/0103-library-rows-show-whole-names-and-meanings.md)). Search ranks exact terms, then prefixes, then terms containing the query, then meanings.
- An expression's page shows its meaning, example, translation (when there is a Translate language), category and
  review state, and can hide or restore it. A catalog card also shows its English usage note when present.
  Hiding or restoring another expression keeps Study on the same
  card and face. The plan and answer totals update at once. Undo skips a hide already reversed and an
  expression the learner deleted. Signing out clears Undo.
- **Add an expression**: the English term is required; meaning and a private note are optional. Similar catalog
  cards are suggested. Only an exact match is labelled Already in Fluent. Edit a personal expression
  in Mine without changing its ID, history or a submission already received by the editor (0189).
  Keep private (default off, [0117](../decisions/0117-keep-private-starts-off.md)) keeps it from the editor. Switched off, the term, meaning and
  meaning language are sent to the editor; the status shows Queued, With editor, Accepted, Not accepted or
  Withdrawn. Once a release has a catalog card with the same words, a shared expression's page says it is now in
  Fluent and links to the official card; the learner may delete their own. The note never goes to the editor; it is kept on the phone and in the learner’s own account (0114).

## Progress

All computed on the phone from local history. Before the first rating the page says only what it will show, with
Go to Study ([0090](../decisions/0090-progress-on-the-first-day.md)).

- **Estimated recall**: the sum of current recall probabilities over studied, non-hidden cards, with its change
  against the past estimate nearest to 30 calendar days ago. Show the actual number of days.
- **Scheduled recall**: of the first rating per card per day given when a review card was due (not early, not a
  new card), the share rated Knew it (Recalled or Effortless before 0030).
- **Activity** for Today, 7 days and 30 days: ratings, new cards, time studied, days studied (7 and 30 days) and a
  bar chart per hour or day. Use this phone's local days for all activity. On return, keep the selected period
  and update its figures for the new day or answers from another phone
  ([0459](../decisions/0459-progress-local-days.md)). Scheduled recall shows the retention target beside it.
- **New-cards suggestion** (decision 0065): when the learner profile suggests a different number of new cards per
  day, one sentence says why, with Try N a day (changes the setting and today's plan at once) and Not now (quiet for
  14 days).
- **Coming up**: reviews due on each of the 7 days after today, so it shows the same days as the 7-day chart; today's
  and overdue reviews are Study's ([0104](../decisions/0104-progress-charts-line-up.md)). Each bar shows its number.
- **Hardest for you**: the five expressions missed most lately, by the measure Listen uses, each with its meaning;
  one line says why they are there; each opens its card.
- **Your level** (decision 0082): Basic, Medium, Difficult or Very difficult, after the activity figures
  ([0327](../decisions/0327-progress-week.md)). While the first 10
  new cards place the learner it says how many have been answered.

## Audio

- Three slots per card: the expression, its English meaning and its English example
  ([0005](../decisions/0005-audio-scope-and-format.md)). The audio index selects a recording.
  If the recording is missing offline, tapping Play asks the learner to reconnect.
  For text without a recording, only a US English voice the browser identifies as installed
  may read the line. If the phone offers speech but has no such voice, Play asks the learner
  to install one ([0457](../decisions/0457-local-pronunciation.md)). Listen uses recordings only.
- Leaving the screen or bringing a different card back with Undo stops the old pronunciation.
  A failed tap leaves Undo available for the full five seconds before showing the message.
  A retry clears the message. Automatic play stays quiet on failure.
- Speeds 1×, 0.75× and 0.5× with the pitch kept. US accent; UK is parked, and Pronunciation offers no accent choice
  until it is published ([0105](../decisions/0105-no-accent-choice-before-uk-recordings.md)).
- **Play automatically** (Settings › Pronunciation, both off by default, [0059](../decisions/0059-card-turns-both-ways.md)):
  the expression once when a card arrives, the meaning once when its back first shows. Turning the card back and
  forth or Undo never plays them again, and the play buttons stay. A phone may keep the first card of a visit
  quiet until the learner's first tap.
- Smart download starts with the current and next cards and the next round (0148). After eight
  seconds in Study it can use idle time to prepare up to 200 cards, subject to data and storage
  limits (0226). Predictions never add a review or change a goal. Full library covers Study
  recordings. Listen has a separate queue. Full library can pause and resume, and waits on
  detected cellular connections unless the learner allows mobile data. Some browsers cannot
  identify the connection.

## Listen ([0050](../decisions/0050-listen-on-the-phone.md), [0051](../decisions/0051-listen-plays-one-recording.md), [0071](../decisions/0071-listen-plays-one-long-playlist.md), [0099](../decisions/0099-listen-plays-missed-expressions-then-the-whole-catalog.md))

- The Listen tab plays, hands-free, one long pass: first every expression the learner missed recently and has not
  heard since, hardest first (the harder catalog card when the record is the same,
  [0410](../decisions/0410-equal-misses-play-the-harder-card-first.md)) or shuffled, then the whole catalog of their topics, very difficult and difficult cards
  first and easier ones coming in after the first 30%. Hidden cards and cards whose latest rating is Mastered stay out. Each expression is a soft cue, the English expression, a silent wait to recall its meaning (2, 5 or 10 seconds, initially 5), then the meaning in the Meaning language, the English example and the expression once more.
- Offered once the release has Listen recordings. Opens after 5 different expressions have a recent miss; before
  that its tab opens a screen that explains the rule with the progress ("2 of 5 expressions"). Stays open once a
  list has played.
- Listen opens on its player ([0533](../decisions/0533-listen-opens-on-the-player.md)), silent, with the expression
  the pass stopped on, or one sentence on how it works before anything has played. The first expression is prepared
  while it waits, and the rest downloads while it plays. Until Play nothing sounds, counts as listened or moves the
  place, whatever opened it. Start from the beginning is a second button; the place it replaces stays until the new
  recording sounds. An icon in the top bar opens the choices in Settings › Listen.
- Play when opened, off at first in Settings › Listen, makes a tap on Listen's tab open it already playing from where it
  stopped. An app that opens on Listen by itself still waits for Play.
- New expressions missed since then come right after the one playing, even if the pass played them already. At the end
  of a pass the next one starts by itself in a new order. The player's top bar
  shows the hour of listening the learner is in, as Study's shows its plan, with the time since the pass began at one end
  and where the hour ends at the other, and the position stays for a screen reader ([0521](../decisions/0521-listen-time-in-the-top-bar.md)). Earlier rows are muted because a jump may skip them ([0427](../decisions/0427-listen-place-and-recall.md)).
- Previous, Play or Pause and Next, the list in a sheet, Hear meaning now and Skip intro.
  Speed and Time to think each offer three values with a checkmark. Tap a value or outside to dismiss
  ([0209](../decisions/0209-listen-values-only.md)). The lock screen controls the same list and shows the expression playing over the app icon
  ([0102](../decisions/0102-the-lock-screen-names-the-expression.md)). Speed 1×, 0.75× or 0.5× with the pitch kept, applied at once; waits stay exact at
  every speed. Guided narration on the first list, Minimal afterwards unless chosen. Shuffle (in the player's top
  bar and the choices) plays the missed expressions in a shuffled order. The wait, guidance and Shuffle apply
  from the next expression.
- If French recordings are missing and English is available, the learner can choose English
  instructions and spoken meanings for this visit. Written text and saved preferences stay
  as chosen. The learner starts playback (0160).
- Offline playback lasts as far as verified recordings allow. Listen prepares up to 20 expressions
  ahead on detected cellular data without bulk permission, up to 150 otherwise.
  It saves no rating, leaves the daily plan and Progress unchanged, and sends
  nothing about the list. Usage statistics count only how Listen is used: opened, passes started, resumed and
  finished, time playing ([0064](../decisions/0064-more-usage-statistics-and-listen-counts.md)). The place in the pass survives closing the app.

## Settings

Settings starts with the account card. The address and progress status open Account & data. The circle beside
them opens the only place to set or clear initials. They stay on this phone for this account
([0152](../decisions/0152-private-initials.md)). Three groups of rows follow, each row opening its own screen
([0145](../decisions/0145-settings-groups-by-subject.md)). **Learning**: Study (new cards per day and their topics,
General executive, Supply chain & operations and Contracts & legal, at least one on, decision 0082; confirm before
hiding, show what each swipe did and the swipe guide; the review schedule, 85, 90 or 95% retention and a 180, 365 or
36,500 day maximum interval), Explanations (meaning language and Translate to,
[0009](../decisions/0009-meaning-language-and-translation.md); Translate follows the browser's Portuguese, Spanish or
French and is off without one, unless picked here, [0093](../decisions/0093-translate-follows-the-browsers-language.md);
in English it is the Translation assistance switch, off by default, with Português or Español,
[0118](../decisions/0118-translation-assistance-in-english.md)), Pronunciation (speed and Play
automatically) and Listen (Play when opened, time to think, speed, guidance, order of the missed expressions; also
opened by the icon on Listen's player, [0533](../decisions/0533-listen-opens-on-the-player.md)). Study, Pronunciation and
Listen follow the account to the learner's other phones ([0551](../decisions/0551-study-pronunciation-and-listen-follow-the-account.md)).
**This phone**:
Appearance & language (Automatic, Day, Night; device language, English, Português, Español, Français), Reminders (Off,
After a day without studying, Every week), Offline downloads (cards and pronunciations, with Listen recordings separate) and Add to Home
Screen while in a browser tab. **About** includes Report an issue. Open a private editor in Fluent.
Count the tap separately, even if the writer cancels. With sharing off the tap is anonymous.
With sharing on, send pending statistics and the permitted technical details immediately.
The form is one card with the words and, if the learner picks one from the phone, a screenshot with a ✕ to remove it
([0523](../decisions/0523-report-form-screenshot.md)). The draft stays on the phone for a week. Send report shares only the
message, the screenshot, the account identity and, when usage sharing is on, the app and device with Admin › Health. Explain who can read it,
retain the text through connection failures and ask before discarding it
([0462](../decisions/0462-private-issue-reports.md)). Once the server confirms, a calm screen thanks the
learner, says the team tries to answer as fast as possible (typically within 2 business days, to the account email)
and animates once, still with Reduce Motion ([0520](../decisions/0520-report-sent-screen.md)). Share Fluent opens the
phone's share sheet ([0044](../decisions/0044-share-fluent.md)). By invitation replaces Share Fluent with
[Invite](invitations.md). About Fluent shows version, check for updates and storage
protection. Account & data groups progress saved to the account, the backup file,
usage statistics and sign out. At the very bottom, a quiet "Support Fluent" line opens a short note.
One centred column ([0177](../decisions/0177-support-sheet.md)) holds the note, a link to the source code on GitHub,
a button to support the creator on Ko-fi ([0013](../decisions/0013-support-the-creator.md)) and the Pix key,
Copy key button and QR code
([0080](../decisions/0080-pix-in-support-fluent.md)). Under it, "Open source on GitHub" opens the repository
([0049](../decisions/0049-source-code-link.md), [0122](../decisions/0122-fluent-is-open-source.md)).

## Home Screen and reminders ([0024](../decisions/0024-home-screen-and-reminders.md))

- **Add to Home Screen.** On an iPhone, the welcome recommends it before signing in (0079).
  On Android the welcome offers installation under Get started, unless installed or put off
  ([0292](../decisions/0292-android-welcome-install.md)). In a browser tab, after
  a finished session, the first offer on All done, never under the card
  ([0075](../decisions/0075-first-open-like-a-finished-app.md)): Install on Android (one tap,
  Chrome's prompt), Show me on iPhone: the browser's own buttons in order (the Page Menu and Share in Safari 27, ⋯,
  Share and View More in Safari 26, Share in earlier Safari, then Add to Home Screen) with an arrow at the first one on
  a phone held upright, and Safari first for a page opened inside an app
  ([0074](../decisions/0074-home-screen-steps-point-at-the-button.md),
  [0119](../decisions/0119-harden-add-to-home-screen.md)).
  Not now, or closing Chrome's prompt, waits two weeks, at most three times; a prompt Chrome refuses shows the
  browser's menu steps. Never shown once installed, nor on a computer, which keeps its browser's own install button.
  An Android browser without Chrome's prompt (Firefox, Samsung Internet) gets menu steps on the welcome and in Settings;
  a page inside an app gets a browser first and Copy link
  ([0088](../decisions/0088-home-screen-steps-on-android-and-copy-link.md)). The install manifest shows Android four
  screenshots of the app ([0091](../decisions/0091-install-screenshots-and-pwa-check.md)).
- **Opening from the Home Screen.** An iPhone shows the app icon in the middle of the page colour, in the phone's
  Day or Night look, and the app keeps that icon in place until its first screen
  ([0087](../decisions/0087-an-iphone-launch-image.md)). Android draws the same from the install manifest.
- **Reminders.** Off until the learner turns them on in Settings › Reminders; nothing offers them
  ([0112](../decisions/0112-reminders-only-when-asked.md)). After a day without studying: each study moves the next
  reminder to a day later, so a learner who studies every day gets none. Every week: at the time of day they were
  turned on. Fluent sends one within a minute or two of its time, and never twice
  ([0572](../decisions/0572-reminders-every-minute.md)). On iPhone only in the Home Screen app. Notifications carry no card or progress.
- **Phone screens.** A window outside the portrait phone range shows “Optimized for rectangular phone screens” with Continue in this browser ([0164](../decisions/0164-phone-window.md)).

## Offline, updates and data

- Once set up, the installed app opens and studies offline. A returning learner can see
  the first card without any network, authentication or update check.
- A background check can install a release only after all required objects verify. The new
  release opens on navigation. Returning after five minutes can trigger a reload in Study, subject
  to the [update and recovery rules](../architecture/cache-offline-release-spec.md).
- Learning history, progress, personal notes and settings are written on the phone first, and Fluent never waits for
  the network to study. **Save progress to the cloud** ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md),
  [0115](../decisions/0115-one-rule-for-progress-conflicts.md)): a copy of the answers, hidden cards, expressions with
  their private notes, Progress estimates, the answer to Hide card's question ([0550](../decisions/0550-hide-question-follows-the-account.md))
  and every other choice on Study, Pronunciation and Listen ([0551](../decisions/0551-study-pronunciation-and-listen-follow-the-account.md))
  syncs with the learner's own phones. Explanations and the choices under This phone stay on each phone. A release that cannot read part of it waits for its update there and says so. Settings › Account & data
  shows Last account update, pending changes and Save now. Save automatically starts on. When
  switched off, no progress goes to the account until Save now (0162).
  Ordinary automatic saves are scheduled three seconds after launch, within four minutes of a
  change, every five minutes in use, two seconds after a return to the screen or network, and
  as the app leaves the screen. Failures, large histories and High load can delay completion.
  Immediately after sign-in only, an empty phone with automatic saving on, a connection and
  possible saved progress can wait up to 15 seconds for a restore. After four seconds the phone
  explains the wait. Remaining changes can arrive after study starts (0188).
  Answers are immutable and deduplicated. For other items the most recent change wins.
  The account restores the last 35 days in full. For earlier days it keeps the answers needed for
  schedules, Undo, level and Listen, every miss included, with estimates and deletion markers. Original phones
  retain their complete local history ([0233](../decisions/0233-phone-checkpoints.md), [0518](../decisions/0518-checkpoints-keep-every-miss.md)).
  Account & data can export a checksummed file and merge it on another phone. The receiving
  phone keeps its choices for automatic saving, usage sharing and sharing confirmation.
  When the progress has not reached
  the account for a week and the learner has studied on 14 days since their last backup, All done offers a backup, at
  most once a month ([0089](../decisions/0089-a-backup-reminder-on-all-done.md)). With automatic saving on, signing out tries to send pending changes. Signing out
  locks the profile without deleting it.
- **Usage statistics** ([0011](../decisions/0011-usage-statistics.md),
  [0064](../decisions/0064-more-usage-statistics-and-listen-counts.md)): daily counts of sessions, ratings,
  gestures, audio, screens, moves between screens, taps on named controls and where the app was put away
  ([0483](../decisions/0483-hot-spots.md)), choices changed in Settings, how far the day's plan got, Listen use, speed, tap response
  and error counts, stored on the phone while offline and uploaded about once a day, at a moment drawn in the session (decision 0480). Never which card, card text, notes or answers. Settings › Account & data switches them off.
  The phone keeps 90 days for its local profile. Days marked local only stay private even
  after sharing resumes. The upload and named reporting window is 30 days. Each account's
  own store keeps its phones' reports for 31 days ([0570](../decisions/0570-usage-in-the-learners-store.md)).
  Anonymous totals last 13 months. Issue reports expire after 13 months and attempts after three calendar months (0236, 0491).
- **Fault reports** ([0481](../decisions/0481-fault-reports.md)): while sharing and the owner's fault details are on,
  the first of each fault of a day goes at once with the places in Fluent's own scripts its stack names, its message
  with anything that could be the learner's words taken out, and the last 20 counters added before it. Admin › Health
  shows the newest 20 of a fault with the account; cleanup deletes them after 7 days, and Clean up now runs it at once.

## Link previews ([0211](../decisions/0211-share-fluent.md))

The image offers advanced English practice to people who already speak it well. The title gives the size of
the catalog and the description explains the practice. Both Share Fluent actions use the browser’s language
for the invitation and preview, including when copying the address offline. A pasted bare address follows
the preview request’s preferred language. English is the fallback. The link never changes the reader’s settings.
The four PNGs stay outside phone downloads. Search engines can read the page but do not list it.

## Admin console

Admin is online and in English. A desktop opens Overview with a scrollable sidebar. A phone
opens Invitations. A link to a section takes precedence. Both layouts keep the same controls,
counts and empty states in Day and Night ([0229](../decisions/0229-admin-workspace.md)).
At double type the selected tab remains visible, actions stack and Close stays in reach while
a long invitation scrolls ([0231](../decisions/0231-admin-phone-controls.md)).
At 320 pt, actions and the reports they affect fit together. A wide comparison scrolls
inside its panel with a finger or the keyboard. Every day in the chart can be read below
it or in the table ([0232](../decisions/0232-admin-tables.md)).

An administrator can make a passkey for Admin in Your passkeys, the last section, and open Admin with it instead of Google
([0535](../decisions/0535-passkeys-for-the-admin.md)). The first is made straight after Google. It opens only Admin, and
ends when it is removed or the person stops being an administrator. The section shows only where the browser can keep one.

If Admin cannot check the session, Reload tries the same section again.
Sign out hides the workspace and its messages immediately. If the server
does not confirm, warn that the account may still be open and offer
Sign out again ([0460](../decisions/0460-admin-session-checks.md)).

Invitations (individual codes, groups, sharing and seat management), Health (release reports,
private reports, issue attempts, fault details with examples, and Clean up now), Overview (sign-up mode, daily cap, optional pace, High load, sign-in activity and Ko-fi tips), Usage (with who comes back by
sign-up week and who stopped, decision 0066), People (search, joined this week, each person's last 7 days as counts and fault reports,
block and unblock, invite, roles, sign-in codes in relay mode and, on staging, start as new
([0402](../decisions/0402-start-as-new.md))), Submissions (accept or reject),
Catalog (read-only, with audio coverage) and Releases (history and rollback).

Usage counts everyone who reported activity in the period. Learner details
cover up to 30 days. Above 100 people sharing statistics, Show learners opens
the first 100, the most recent report first. Show more keeps the totals for the whole
period ([0237](../decisions/0237-admin-analytics.md)).

### High load mode

Overview can switch High load mode on or off or leave it on Automatic
([0241](../decisions/0241-high-load.md)). Show the expected wait for a
code and offer Google first. During high load allow another code after two
minutes. Pause Full library for an hour and space automatic saves fifteen
minutes apart. Keep study, offline files, restores and Save now available.

### Owner alerts

Health shows each incident and its latest count or recovery in UTC
([0242](../decisions/0242-owner-alerts.md)). Only the owner signed in
with Google can enable push alerts. A private Telegram chat can receive
the same warnings. Sign-in and study never wait for delivery.

### Optional sign-up pace

A site can limit new accounts per minute in Overview. The default is
zero, meaning off. The pace exempts existing accounts. A newcomer
may retry a valid code after a minute. An invitation stays available
until an account is created or the invitation ends (0243).

## Quality bar

| Area | Requirement |
| --- | --- |
| Launch | First card within 500 ms of a warm launch, with no network |
| Rating | Saved within 50 ms; the next card is ready before the outgoing card leaves |
| Motion | At least 99% of frames on time during swipes and screen changes on a mid-range phone, at the display's rate |
| Audio | A cached clip starts within 100 ms |
| Size | Launch scripts including the largest language bundle, learner styles and all learner scripts stay within the compressed [budgets](../../tools/quality/budgets.json), which hold the numbers |
| Accessibility | WCAG 2.2 AA in Day and Night; 44 pt touch targets; usable at 320 pt wide and with larger text; VoiceOver and TalkBack; Reduce Motion respected |
| Languages | Learner interface copy in English, Brazilian Portuguese, Spanish and French; headwords and examples in English |
| Platforms | iOS 16.4 or later (haptics from iOS 18) and Chrome on Android 111 or later, installed to the home screen |
| Reliability | No lost rating: one transaction per rating; Undo always available; updates atomic with rollback |

The usage statistics report launch time, save time, audio start time and frames on time per platform from
learners' phones, so these targets are measured in the field, not only in the lab.

## Not in Fluent

Social features, rankings, streaks, advertising, runtime AI and speech grading.
Parked for now: UK audio, Anki export, in-app catalog editing, email sending without a domain
([0010](../decisions/0010-parked-items.md)).
