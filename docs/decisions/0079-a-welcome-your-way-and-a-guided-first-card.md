# 0079 A welcome, Your way and a guided first card

**Status.** Accepted, amended by [0092](0092-one-paid-run-for-english.md) (the welcome card plays a recording) and
[0093](0093-translate-follows-the-browsers-language.md) (Your way speaks of the learner's own language) and
[0101](0101-continue-in-safari-warns-first.md) (Continue in Safari is quieter and warns first) and
[0134](0134-study-keeps-the-answer-in-sight-and-says-what-it-counts.md) (the answers are not dimmed; the second tip
follows the answer) and [0136](0136-sign-in-takes-a-cancel-calmly-and-a-new-account-opens-at-once.md) (the welcome card's sentence, Your way's notes) and [0138](0138-every-word-whole-every-choice-by-keyboard.md) (on a very short screen the note on adding Fluent moves into the reading).
Recorded on 14 December 2026. Stage 2 of [0075](0075-first-open-like-a-finished-app.md).
Amends [0030](0030-two-grade-study-card.md) (the hints on the first cards) and
[0024](0024-home-screen-and-reminders.md) (when an iPhone is asked to add Fluent to the Home Screen).

**Context.** Someone new opened Fluent straight on Sign in, with no word on what the app does. On an iPhone, a
person who signed in from Safari and then added Fluent to the Home Screen had to sign in again there, because the
Home Screen app keeps its own storage. The first card said only "Tap the card to check." and then "Did you remember
it?", so the swipes, Know it by heart and the meaning language were found by chance. The owner approved the drawn
screens for this stage on 13 December 2026 (mockups 27 to 31, drawn in Portuguese).

**Decision.**

- **Welcome.** Someone with no account on this phone opens on `/welcome`: the Fluent mark, a card to try ("in the
  same breath": a tap turns it to its meaning and back, as a study card turns), a title ("Advanced English, one
  expression at a time"), one line on how it works, and Get started. Its play button says the expression with the
  phone's English voice: before signing in no recording can be read, since recordings are only served to a session
  (0019). A learner who signed out still opens on Sign in, which has Back to the welcome only when it came from it.
- **Home Screen first on an iPhone.** In a browser tab on an iPhone, the welcome's first button is Add to Home
  Screen, which opens the steps of [0074](0074-home-screen-steps-point-at-the-button.md), with "Recommended: it
  opens like an app and keeps your progress on this iPhone." and Continue in Safari (Continue in the browser in
  other browsers) under it. Signing in happens once, in the app that will be used. The offer on All done (0075)
  stays for whoever continued in the browser.
- **Your way.** After the first sign-in on a phone (no card studied on it, and Your way never answered), two choices
  come before the first card: meanings in English or in the learner's own language (the interface language, or the
  Translate language when the interface is English), and 5, 10 or 20 new cards a day, 10 at first. A note under
  each says what the choice means. Skip keeps the defaults. Both stay in Settings. It is shown once per phone;
  `choicesMade` in the settings records the answer. Counters `yourWay.chosen` and `yourWay.skipped`.
- **Guided first card.** Three tips in a bubble on the card replace the one-line hints. On the front: try to
  remember, then tap the card; the answers wait, dimmed. On the back: tap Knew it or swipe the card to its side,
  and Missed it to the other, named from the learner's swipe layout. On the next card: Know it by heart, by button
  or swipe up. Each says "1 of 3" and has Skip tips; the last has Got it. They end after the answer to the next card.
  Show tips in the study menu brings them back, as before. Counter `tips.skipped`.
- **Not in this stage.** The iPhone launch image (0075, stage 2) comes in its own small change, since it needs an
  image for each screen size.

**Sizes.** Welcome and Your way are in the script of the signed-out screens, which goes from 5.3 to 6.9 KB gzip;
Your way loads with it after the first sign-in. The copy in four languages and the tip bubble are in the launch
scripts, which go from 116.6 to 119.3 KB of their 120 KB. All learner scripts go from 140.8 to 145.1 KB, so that
budget goes from 141 to 146 KB; the one stylesheet (Vite's CSS split is off) goes from 9.9 to 10.5 KB, so its budget
goes from 10 to 11 KB. The launch budget stays at 120 KB. The tab bar (stage 3) needs room there: the copy of all
four languages is about 25 KB of the launch scripts, and loading only the interface language's copy is how stage 3
makes it.

**Cost.** Someone new sees one screen before Sign in and one after it; both are quick to pass. A learner who signs
in on a new phone sees Your way once more there, since choices are kept on the phone. An iPhone user who follows the
recommendation leaves Safari before signing in, so a session started in Safari is never used.
