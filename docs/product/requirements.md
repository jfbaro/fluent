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
  Portuguese, Spanish or French speakers, on an iPhone or Android phone. Anyone can
  sign up by confirming a code sent to their email ([0014](../decisions/0014-open-sign-up-and-abuse-protection.md)).
  The learner app is phone-only and installs to the home screen.
- **Administrators**: control sign-up, block or invite people, relay sign-in codes, review shared expressions,
  publish and roll back releases, and read usage statistics, from `/admin` on a phone or a computer.
- **One address**: learner at `/`, admin at `/admin`, API at `/api/v1`, all on one Cloudflare Worker
  ([0001](../decisions/0001-one-worker-at-one-address.md)).

## Terms

| Term | Meaning |
| --- | --- |
| Card | One sense of an English expression in the catalog, with a stable ID |
| Personal expression | An expression the learner added; Private is never sent to the editor, shared goes to the editor |
| Rating | Missed it, Knew it or Know it by heart, given on either face ([0030](../decisions/0030-two-grade-study-card.md), [0059](../decisions/0059-card-turns-both-ways.md)) |
| Hide | Removes a card from study without a rating; reversible in Library |
| Daily plan | The cards set for today: due cards first, then new ones |
| Swipe layout | Which of Missed it and Knew it each sideways swipe gives, on both faces |
| Release | One published version of the app and its content, named by a generation number |
| Usage statistics | Daily counts, timings and error counts a phone uploads about once a day |

## First open ([0079](../decisions/0079-a-welcome-your-way-and-a-guided-first-card.md))

- **Welcome.** Someone with no account on this phone opens on a welcome: what Fluent does, in one title and one
  line, with a card to try (tap to see its meaning and a sentence from a meeting that uses it, and back; its play
  button plays its recording) and Get started. In a browser tab on an iPhone it recommends Add to Home Screen first, with Continue in Safari (or
  Continue in the browser) as the second, quieter choice; that one first says in a sheet that the browser can't
  send reminders and keeps its progress apart from the Home Screen app, with Add to Home Screen and Continue anyway
  ([0101](../decisions/0101-continue-in-safari-warns-first.md)). A learner who signed out opens on Sign in, not on
  the welcome.
- **Your way.** After the first sign-in on this phone, before the first card: meanings in English or in the
  learner's own language (the browser's Portuguese, Spanish or French; only the next choice without one, 0093), and
  5, 10 or 20 new cards a day (10 at first), each note saying they come on top of the day's reviews
  ([0136](../decisions/0136-sign-in-takes-a-cancel-calmly-and-a-new-account-opens-at-once.md)). Skip keeps the
  defaults; both stay in Settings. Shown once per phone, never to a learner who has studied on it.
- **Guided first card.** Three short tips instead of a tour: on the front, try to remember and tap the card; on the
  back, after the answer and never in its place, which button or side means Knew it and Missed it, in the learner's
  swipe layout ([0134](../decisions/0134-study-keeps-the-answer-in-sight-and-says-what-it-counts.md)); on the next card, Know it by heart. Each says "1 of 3" and has Skip tips; the last has Got it. They end
  after the answer to the next card. Show tips in the study menu shows them again.

## Sign-in

Sign in leads with Continue with Google; a code is the text button under it, named after where the code comes from
([0076](../decisions/0076-sign-in-says-where-the-code-comes-from.md)). Where an administrator relays codes, they are
by invitation only: the screens say the person who invited you gives the code, and send everyone else back to Google.
Email, then a six-digit code ([0008](../decisions/0008-sign-in-code-delivery.md)), sent in the language the sign-in screen shows, through Resend once a
domain is verified there ([0107](../decisions/0107-resend-emails-sign-in-codes.md)), as a verification code that Gmail's Copy code and
Apple Mail's AutoFill can find ([0121](../decisions/0121-sign-in-emails-for-mail-apps-that-find-codes.md)). A code pasted, or filled in at once from Mail or a keyboard's
suggestion, signs in as copied: with its space or dash, or in a line of the email. A new address becomes an account
when its code is confirmed. An invisible human check runs on the email screens; Resend waits a minute; one browser can ask codes for two addresses,
then waits 15 minutes before a third (resends never count); limits per address and per network, and a daily cap on codes to new addresses, keep one person or
script from flooding inboxes or the email quota ([0014](../decisions/0014-open-sign-up-and-abuse-protection.md)). Continue with Google
signs in to the account with the same address, or creates one when sign-up is open; it needs no email
([0022](../decisions/0022-sign-in-with-google.md)). Closing Google's page without choosing an account goes back to Sign
in with a quiet line and Google in focus; a failed check or connection is said beside the button and never marks the
address wrong ([0136](../decisions/0136-sign-in-takes-a-cancel-calmly-and-a-new-account-opens-at-once.md)). A session lasts 180 days after its last use, and the app renews it once a day, so learners rarely see these
screens. When a session has ended, study goes on and All done offers Sign in again, so new releases come again
([0106](../decisions/0106-no-phone-stays-behind-in-silence.md)).
Blocking an account ends its sessions and takes precedence over a sign-in already under way.

## Getting around ([0084](../decisions/0084-tabs-at-the-bottom.md))

- Five tabs at the bottom, each an icon with its name: Study, Listen (once the release has Listen recordings),
  Library, Progress and Settings. They show on each tab's first screen and the screens under it, and not while
  signed out, on Your way, on Add expression or in the Listen player. The tab on show is in the accent colour.
- Study is always at the foot of the history: another tab opens just above it, in place of the tab that was there,
  so Back (Android's too) leads home in one step. The tab on show returns to its first screen; tapped there, it
  scrolls to the top. A tab's first screen has no Back button and no edge swipe back.
- Study's ⋯ menu keeps only what acts on the card: Show tips and Undo.

## Study

1. **Question face.** The expression, a play button for its pronunciation and a progress count (cards done of
   today's plan). A tap on the card, Space or Enter turns the card over to its answer face, and another tap turns
   it back ([0021](../decisions/0021-card-turns-over.md), [0059](../decisions/0059-card-turns-both-ways.md)). For
   the keyboard and screen readers a Show meaning button (Show expression on the back) does the same.
2. **Answer face.** The meaning (with its own play button), an English example with the expression in bold
   (with a play button) and Translate, in the learner's own language (none without one,
   [0093](../decisions/0093-translate-follows-the-browsers-language.md)). In English, Translate shows only with
   Translation assistance on, and a tap shows the meaning and example in Portuguese or Spanish in place of the
   English, and back; every card starts in English, and nothing on the card moves
   ([0118](../decisions/0118-translation-assistance-in-english.md)). It does not repeat the expression as a heading, so the meaning and example
   have the room; a screen reader still hears the expression first.
3. **Rate, from either face.** Both faces end with the same buttons: Missed it and Knew it side by side as the
   swipe layout places them, then Know it by heart above Hide card, each with the arrow of its swipe. A button, a swipe or a key rates the card in one
   local transaction, the card slides away to its side, the next card rises in, and a toast offers Undo for five
   seconds. Keys: Space or Enter turns the card, 1 Missed it, 2 Knew it, 3 Know it by heart, H hides, Z undoes,
   T shows or hides the translation on the back.
   Missed it rates from the front too, by swipe, button or key, as the other ratings do
   ([0096](../decisions/0096-missed-it-rates-from-the-front.md)); a tap turns the card first for the meaning.
   What the swipe did rises from its side in the rating's colour and fades
   ([0020](../decisions/0020-swipe-result.md)); Settings can turn this off.
4. **Hide.** A button or a swipe down, on either face. It asks first, naming the card, unless the learner chose
   "Don't ask me again", and Undo restores the card.
5. **End of a session.** The app tells apart a finished plan ("All done for today", with the next review time)
   and an empty plan. It never stops to wait for a learning step
   ([0057](../decisions/0057-studying-never-stops-to-wait.md)). All done offers Keep going in sets of 10 for a
   learner who wants more: new cards then come in rounds of 10 on their own while the next days have room for their reviews
   ([0110](../decisions/0110-new-cards-go-on-while-the-next-days-have-room.md)). It makes at most one offer per
   visit, never a reminder ([0112](../decisions/0112-reminders-only-when-asked.md)): after 14 study days without
   one a backup, or, once per phone after a strong day, an invitation to share Fluent
   ([0044](../decisions/0044-share-fluent.md)).

A failed save keeps the card on screen and says so. A rating never appears under the learner's finger before the
card has settled, and a tap that turns the card cannot become a rating.

## Gestures ([0030](../decisions/0030-two-grade-study-card.md), [0059](../decisions/0059-card-turns-both-ways.md), [0070](../decisions/0070-a-round-then-the-missed-cards.md), [0072](../decisions/0072-swipes-slide-away.md))

| Default | Either face | FSRS grade |
| --- | --- | --- |
| Tap | Turns the card over, front to back and back to front | none |
| Left | Missed it | 1 (Again) |
| Right | Knew it | 3 (Good) |
| Up | Know it by heart: the card comes back much later | 4 (Easy) |
| Down | Hide card, asking first as its button does | none |

Up and down act only while the face's text fits the card; when it needs to scroll, up and down are the text's and
the Know it by heart and Hide card buttons act. A swipe never turns the card: Missed it rates from the front as from
the back ([0096](../decisions/0096-missed-it-rates-from-the-front.md)).

- The card follows the finger, flat on the screen, tilting a little sideways as a card held in the hand does (dragged
  up, it slows near the top of the screen, so its label stays in sight).
  Released far or fast enough it slides off the screen at the finger's speed while the rating is saved, and the
  next card rises in from beneath; a button or key sends it the way its swipe goes. Undo slides the card back in
  from where it left. A turn between the faces (a tap, Space or Enter) moves only the words: those of the face
  being left fly up and fade, and the other face's rise into their place; the card and its buttons stay still
  (decision 0100). A short, reversed or
  interrupted drag returns to rest without recording anything. On Android and on
  iPhone (iOS 18 or later) a light haptic tick marks the point where releasing acts.
- Reduce Motion fades every motion of the card where it is. Only transform and opacity move.
- A drag that starts on the meaning or the example moves the card too; while the text scrolls, a drag up or down
  scrolls it.
- **Hints.** The guided first card (see First open) takes the place of the one-line hints. A learner who
  used the four swipes from before 0030 sees a short note about the ratings once.
- **Swipe layout.** Settings › Swipe guide explains the four swipes and lets the learner swap the sides of Knew
  it and Missed it; up always means Know it by heart and down Hide card. The buttons follow the swipes. Keyboard keys belong to
  ratings and never move.
- **Back.** In the installed iPhone app, a drag from the left edge pulls the screen back and reveals the
  previous one, as in native apps. Android uses its system back gesture.

## Scheduling

- FSRS-6 through `ts-fsrs` on the phone: 90% desired retention, 365-day maximum interval, one learning step and
  one relearning step, both of 10 minutes ([0057](../decisions/0057-studying-never-stops-to-wait.md)). Knew it on a
  new card finishes it for today. Advanced settings offer 85, 90 or 95% and 180, 365 or 36,500
  days.
- Daily plan: due cards first, then new cards up to the daily limit (10 by default; 0 to 30), capped at 100
  distinct cards. Personal expressions with a meaning come before catalog cards. Catalog cards come at the learner's
  level ([0082](../decisions/0082-new-cards-at-the-learners-level.md)): an Elo (1PL IRT) rating that starts at the
  top and moves only with each card's first answer (10 general cards place the learner) chooses a difficulty band
  for each new card from a bell around the level, basic ones only at the basic level ([0137](../decisions/0137-library-and-progress-say-what-they-mean.md)), from the
  topics the learner chose.
  Within a band, cards come in the learner's own shuffled order: the same on every visit and device, each card once,
  priority 1 before priority 2, never two of one category in a row while another can go between
  ([0070](../decisions/0070-a-round-then-the-missed-cards.md)). Reviews follow FSRS alone.
  The limit is a goal, as Anki's is: All done offers Keep going, which adds the next 10 new cards to today's plan, and
  from then on the next 10 come by themselves whenever the plan runs out. A round comes only while no card due today
  is left and each of the next 7 days can take all 10 under the daily cap of 100 reviews; otherwise All done says
  the next days already have plenty of reviews ([0110](../decisions/0110-new-cards-go-on-while-the-next-days-have-room.md)).
  A plan made again during the day (after a setting changes) keeps the cards already answered.
- A round first: every card of the day comes once before a card missed today comes back. A missed card then comes
  after 4 other cards (or as many as are left), never twice in a row, in a shuffled order, at most 3 times a day;
  still missed, it comes back the next day. One left alone waits until its 10-minute step is due. Studying never
  stops to wait ([0057](../decisions/0057-studying-never-stops-to-wait.md)): ratings given before a step is due are
  marked early and left out of scheduled recall.
- At the top, a ring fills with the cards of today's plan answered today, whatever the rating, and turns into a check
  once the plan is done; its label says how many missed cards come back today. Beside it, four counts say what
  today's answers did, each under the arrow of its swipe in the learner's layout: left, up, right and down (Hide
  card). What a swipe did flies from where the card left into its count, which goes up as it lands; with Reduce
  Motion, or "Show what each swipe did" off, the count just goes up
  ([0111](../decisions/0111-a-counter-for-each-gesture.md)). A tap on the ring and counts opens Today's plan, which
  says the same in words ([0134](../decisions/0134-study-keeps-the-answer-in-sight-and-says-what-it-counts.md)).
- An empty plan says why, with a button for each way out: Adjust new cards when new cards per day is 0, See hidden
  cards when cards are hidden.
- A tap on a button counts at once, even just after the card turned; only a second tap at the place of the tap that
  turned it, or that took an answer back, is ignored while the card turns (0134).
- After 2 minutes in the background, a revealed card returns to its question face.

## Library and personal expressions

- Alphabetical list of every card (ignoring accents, case and a leading "a", "an" or "the") with All, Mine and
  Hidden filters. Each row shows the whole expression and the whole meaning
  ([0103](../decisions/0103-library-rows-show-whole-names-and-meanings.md)). Search ranks exact terms, then prefixes, then terms containing the query, then meanings.
- An expression's page shows its meaning, example, translation (when there is a Translate language), category and
  review state, and can hide or restore it. An empty Mine offers Add an expression.
- A personal expression's page has Edit expression in its menu, and Add a meaning when it has none: the same form,
  with the words and private note as saved. A private one stays private; one waiting to go to the editor goes with
  the new words; one already sent stays with the editor as sent, and the form says so ([0137](../decisions/0137-library-and-progress-say-what-they-mean.md)).
- **Add an expression**: the English term is required; meaning and a private note are optional. Similar catalog
  cards are listed as Similar expressions; only a card with the same words is Already in Fluent, with a line that
  Save still keeps the learner's own version. Keep private (default off, [0117](../decisions/0117-keep-private-starts-off.md)) keeps it from the editor. Switched off, the term, meaning and
  meaning language are sent to the editor, after Save asks first (Send to the editor or Keep private, until Don't ask
  me again; Settings › Confirm before sending to the editor brings it back,
  [0132](../decisions/0132-sharing-with-the-editor-asks-first.md)); the editor sees the words, never who sent them. The
  status shows Queued, With editor, Accepted, Not accepted or Withdrawn. Once a release has a catalog card with the same words, a shared expression's page says it is now in
  Fluent and links to the official card; the learner may delete their own. The note never goes to the editor; it is kept on the phone and in the learner’s own account (0114).

## Progress

All computed on the phone from local history. Before the first rating the page says only what it will show, with
Go to Study ([0090](../decisions/0090-progress-on-the-first-day.md)).

- **Estimated recall today**: the sum of current recall probabilities over studied, non-hidden cards, with a line
  saying it is how many the learner would probably recall right now, and its change against the snapshot nearest to
  30 days ago. It does not follow the period below ([0137](../decisions/0137-library-and-progress-say-what-they-mean.md)).
- **Scheduled recall**: of the first rating per card per day given when a review card was due (not early, not a
  new card), the share rated Knew it (Recalled or Effortless before 0030).
- **Activity in the period**, a heading over Today, 7 days and 30 days: ratings, new cards, time studied, days studied (7 and 30 days) and a
  bar chart per hour or day; for 7 and 30 days a line under its heading names the days it covers, in the interface
  language, as does its table for screen readers ([0139](../decisions/0139-dates-colours-states-and-motion-that-hold-up.md)).
  Scheduled recall shows the retention target beside it.
- **New-cards suggestion** (decision 0065): when the learner profile suggests a different number of new cards per
  day, one sentence says why, with Try N a day (changes the setting and today's plan at once) and Not now (quiet for
  14 days).
- **Coming up**: reviews due on each of the 7 days after today, so it shows the same days as the 7-day chart; today's
  and overdue reviews are Study's ([0104](../decisions/0104-progress-charts-line-up.md)). Each bar shows its number,
  in a colour of its own for days to come, 3:1 or more against the card (0139).
- **Hardest for you**: the five expressions missed most lately, by the measure Listen uses, each with its meaning;
  one line says why they are there; each opens its card.
- **New card difficulty** (decision 0082): Basic, Medium, Difficult or Very difficult, under the estimate, adjusted
  by the first answer to each new card; while the first 10 new cards place the learner it says how many have been
  answered. Progress has no shortcut to Settings, which is a tab ([0137](../decisions/0137-library-and-progress-say-what-they-mean.md)).

## Audio

- Three slots per card: the expression, its English meaning and its English example
  ([0005](../decisions/0005-audio-scope-and-format.md)). A published recording always plays when it exists;
  otherwise the phone's own English voice reads the text, offline ([0006](../decisions/0006-device-voice-until-recordings-exist.md)).
- Speeds 1×, 0.75× and 0.5× with the pitch kept. US accent; UK is parked, and Pronunciation offers no accent choice
  until it is published ([0105](../decisions/0105-no-accent-choice-before-uk-recordings.md)).
- **Play automatically** (Settings › Pronunciation, both off by default, [0059](../decisions/0059-card-turns-both-ways.md)):
  the expression once when a card arrives, the meaning once when its back first shows. Turning the card back and
  forth or Undo never plays them again, and the play buttons stay. A phone may keep the first card of a visit
  quiet until the learner's first tap.
- Smart download keeps audio for the current card and the next two ready. Full library downloads everything,
  waits for Wi-Fi unless mobile data is allowed, and can pause and resume.

## Listen ([0050](../decisions/0050-listen-on-the-phone.md), [0051](../decisions/0051-listen-plays-one-recording.md), [0071](../decisions/0071-listen-plays-one-long-playlist.md), [0099](../decisions/0099-listen-plays-missed-expressions-then-the-whole-catalog.md))

- The Listen tab plays, hands-free, one long pass: first every expression the learner missed recently and has not
  heard since, hardest first or shuffled, then the whole catalog of their topics, very difficult and difficult cards
  first and easier ones coming in after the first 30%. Hidden cards and cards whose latest rating is Know it by
  heart stay out. Each expression is a soft cue, the English expression, a silent wait to recall its meaning (5, 10
  or 15 s), then the meaning in the Meaning language, the English example and the expression once more.
- Offered once the release has Listen recordings. Opens after 5 different expressions have a recent miss; before
  that its tab opens a screen that states the rule first, with the progress ("2 of 5 expressions"). Stays open once a
  list has played.
- The first sound comes at once: the first expression is prepared while Listen's screen is open, and the rest
  downloads while it plays. The place in the pass is kept and named ("Paused on "…"", "Expression 2 of 12"): Listen
  offers Resume and Start from the beginning, and
  expressions missed since then come right after the one playing, even if the pass played them already. At the end
  of a pass the next one starts by itself in a new order; the list sheet marks the expressions played in this pass.
- Previous, Play or Pause and Next, the list in a sheet, Hear meaning now, Skip intro, Replay instructions; the lock
  screen controls the same list and shows the expression playing over the app icon
  ([0102](../decisions/0102-the-lock-screen-names-the-expression.md)). Speed 1×, 0.75× or 0.5× with the pitch kept, applied at once; waits stay exact at
  every speed. Guided narration on the first list, Minimal afterwards unless chosen. Shuffle (in the player's top
  bar and Listen's choices) plays the missed expressions in a shuffled order. The wait, guidance and Shuffle apply
  from the next expression; Shuffle says so under the expression, or why the order stays
  ([0135](../decisions/0135-listen-names-where-it-stopped-and-what-a-change-did.md)). While the list plays, the
  player's Back is "Pause and go back".
- Plays with no network as far as it was downloaded (20 expressions ahead, about an hour off mobile data). Offline
  with nothing on the phone yet, it says to start the list before leaving, offers only Go to Study, and gets the list
  ready by itself once back online, without playing. Saves no rating, leaves the daily plan and Progress unchanged, and sends
  nothing about the list. Usage statistics count only how Listen is used: opened, passes started, resumed and
  finished, time playing ([0064](../decisions/0064-more-usage-statistics-and-listen-counts.md)). The place in the pass survives closing the app.

## Settings

Appearance (Automatic, Day, Night), interface language (device, English, Português, Español, Français),
explanations (meaning language and Translate to, [0009](../decisions/0009-meaning-language-and-translation.md); Translate
follows the browser's Portuguese, Spanish or French and is off without one, unless picked here, [0093](../decisions/0093-translate-follows-the-browsers-language.md);
in English it is the Translation assistance switch, off by default, with Português or Español, [0118](../decisions/0118-translation-assistance-in-english.md)),
pronunciation (accent, speed and Play automatically), Listen (time to think, speed, guidance, order of the missed expressions), new cards per day, topics of new cards and of the rest of Listen's list (Business
communication, Supply chain & operations, Contracts and legal matters, at least one on, the last one says why;
decisions 0082 and 0139), confirm before hiding, show what each swipe did, swipe guide, advanced (retention,
maximum interval, mobile data for downloads, share usage statistics, check for updates, storage protection,
version), offline downloads, account and backup, and this phone (reminders: Off, After a day without studying, Every
week; Add to Home Screen while in a browser tab), and about (Report an issue, which opens a GitHub issue, and Share
Fluent, which opens the phone's share sheet, [0044](../decisions/0044-share-fluent.md)). At the very bottom, a quiet "Support Fluent" line opens a short note
with a line saying that the app's code is open source, which opens it on GitHub, a button to the tip page on
Ko-fi ([0013](../decisions/0013-support-the-creator.md)) and Pix: a QR code, the key and Copy key
([0080](../decisions/0080-pix-in-support-fluent.md)). Under it, "Open source on GitHub" opens the repository
([0049](../decisions/0049-source-code-link.md), [0122](../decisions/0122-fluent-is-open-source.md)).

## Home Screen and reminders ([0024](../decisions/0024-home-screen-and-reminders.md))

- **Add to Home Screen.** On an iPhone, the welcome recommends it before signing in (0079). In a browser tab, after
  a finished session, the first offer on All done, never under the card
  ([0075](../decisions/0075-first-open-like-a-finished-app.md)): Install on Android (one tap,
  Chrome's prompt), Show me on iPhone: the browser's own buttons in order (the Page Menu and Share in Safari 27, ⋯,
  Share and View More in Safari 26, Share in earlier Safari, then Add to Home Screen) with an arrow at the first one on
  a phone held upright, and Safari first for a page opened inside an app
  ([0074](../decisions/0074-home-screen-steps-point-at-the-button.md),
  [0119](../decisions/0119-harden-add-to-home-screen.md)).
  Not now, or closing Chrome's prompt, waits two weeks, at most three times; a prompt Chrome refuses shows the
  browser's menu steps. Never shown once installed, nor on a computer, which keeps its browser's own install button.
  An Android browser without Chrome's prompt (Firefox, Samsung Internet) gets the steps in its own menu from Settings;
  a page inside an app gets a browser first and Copy link
  ([0088](../decisions/0088-home-screen-steps-on-android-and-copy-link.md)). The install manifest shows Android four
  screenshots of the app ([0091](../decisions/0091-install-screenshots-and-pwa-check.md)).
- **Opening from the Home Screen.** An iPhone shows the app icon in the middle of the page colour, in the phone's
  Day or Night look, and the app keeps that icon in place until its first screen
  ([0087](../decisions/0087-an-iphone-launch-image.md)). Android draws the same from the install manifest.
- **Reminders.** Off until the learner turns them on in Settings › Reminders; nothing offers them
  ([0112](../decisions/0112-reminders-only-when-asked.md)). After a day without studying: each study moves the next
  reminder to a day later, so a learner who studies every day gets none. Every week: at the time of day they were
  turned on. On iPhone only in the Home Screen app. Notifications carry no card or progress. Whatever stops them
  stays said on the screen: notifications refused by the phone, a choice not saved, the Home Screen still to come, or
  no Web Push here, with Go to Study when there is nothing to choose (0139).
- **Computers.** A wide window with a mouse shows "Fluent is made for phones", with Continue in this browser, as a modal dialog: the page behind waits and Escape continues (0138).

## Offline, updates and data

- After the first sign-in, Fluent opens and studies with no network. Nothing waits on the network before the
  first card.
- New releases download in the background, only the files that changed, and take effect at the next launch, or
  when the learner comes back to study after five minutes away
  ([0055](../decisions/0055-updates-reach-an-app-left-open.md)). A release that fails to start twice rolls back by itself
  ([cache specification](../architecture/cache-offline-release-spec.md)).
- Learning history, progress, personal notes and settings are written on the phone first, and Fluent never waits for
  the network to study. **Save progress to the cloud** ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md),
  [0115](../decisions/0115-one-rule-for-progress-conflicts.md)): a copy of the answers, hidden cards, expressions with
  their private notes, Progress estimates and four study settings is kept in the account and given to a phone signed in
  to it, so changing phones loses nothing. Settings › Account & backup has **Save automatically** (on by default;
  off, nothing is sent until **Save now**), **Last saved** and **Save now**. Saving starts 3 seconds after the app
  opens, within 4 minutes of a change, every 5 minutes while the app is used, when the phone is back online or the app
  back on screen, and as the app leaves the screen; a connected phone in use is never more than 5 minutes behind. A
  phone with nothing stored fetches the account's progress before its first card, for at most 15 seconds, and only
  when the account has some: a new account opens at once. After 4 seconds the wait says it is longer than usual, and
  if it runs out the first screen says the progress is still coming in
  ([0136](../decisions/0136-sign-in-takes-a-cancel-calmly-and-a-new-account-opens-at-once.md)). Phones
  agree by one rule: an answer is kept once and never changed, and for everything else the most recent change wins.
  Account & backup also saves a checksummed file, which says it holds the private notes, and restores it on another
  phone; a restore never changes Save automatically or Share usage statistics, which stay as the phone has them
  ([0131](../decisions/0131-a-backup-never-changes-what-leaves-the-phone.md)). When the progress has not reached
  the account for a week and the learner has studied on 14 days since their last backup, All done offers a backup, at
  most once a month ([0089](../decisions/0089-a-backup-reminder-on-all-done.md)). Signing out saves what waits and
  locks the profile without deleting it.
- **Usage statistics** ([0011](../decisions/0011-usage-statistics.md),
  [0064](../decisions/0064-more-usage-statistics-and-listen-counts.md)): daily counts of sessions, ratings,
  gestures, audio, screens, choices changed in Settings, how far the day's plan got, Listen use, speed, tap response
  and error counts, stored on the phone while offline and uploaded about once every 24 hours. Never which card, card text, notes or answers. Settings › Advanced switches them off.

## Link previews ([0047](../decisions/0047-link-previews.md))

A link to Fluent pasted into WhatsApp, LinkedIn, iMessage, Telegram, Slack, Discord, X or any other app that builds
previews shows a title, a one-line description and a close-up of a real study card. The image is a small PNG that
phones never download. Search engines can read the page but do not list it.

## Admin console

Overview (the red button that pauses sign-ups, the daily cap, sign-in activity, Ko-fi tips), Usage (with who comes back by
sign-up week and who stopped, decision 0066), People (search, joined this week,
block and unblock, invite, roles, sign-in codes in relay mode), Submissions (accept or reject; the words only, never
who sent them),
Catalog (read-only, with audio coverage) and Releases (history and rollback). Online only. Anything that cannot be
taken back asks first (giving administrator access, Accept and Reject, a daily cap of 0), Back moves between the
sections opened, and a request that got no answer says so and offers Reload, never "offline" unless the device is
(decision 0133).

## Quality bar

| Area | Requirement |
| --- | --- |
| Launch | First card within 500 ms of a warm launch, with no network |
| Rating | Saved within 50 ms; the next card is ready before the outgoing card leaves |
| Motion | At least 99% of frames on time during swipes and screen changes on a mid-range phone, at the display's rate |
| Audio | A cached clip starts within 100 ms |
| Size | Entry JavaScript and CSS within 150 KB gzip |
| Accessibility | WCAG 2.2 AA in Day and Night; 44 pt touch targets; usable at 320 pt wide and with larger text, no interface word split; VoiceOver and TalkBack, English text marked English; a group of choices is one Tab stop and answers the arrow keys; every sheet has a way out in sight and its handle drags it down; Reduce Motion respected ([0138](../decisions/0138-every-word-whole-every-choice-by-keyboard.md)) |
| Languages | All interface copy in English, Brazilian Portuguese, Spanish and French; headwords and examples in English |
| Platforms | iOS 16.4 or later (haptics from iOS 18) and Chrome on Android 111 or later, installed to the home screen |
| Reliability | No lost rating: one transaction per rating; Undo always available; updates atomic with rollback |

The usage statistics report launch time, save time, audio start time and frames on time per platform from
learners' phones, so these targets are measured in the field, not only in the lab.

## Not in Fluent

Social features, rankings, streaks, advertising, runtime AI, speech grading and cloud sync of learning history.
Parked for now: UK audio, Anki export, in-app catalog editing, email sending without a domain
([0010](../decisions/0010-parked-items.md)).
