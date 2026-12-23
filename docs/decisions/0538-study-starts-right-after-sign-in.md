# 0538 Studying starts right after the first sign-in

Accepted on 23 December 2026, at the owner's request ("study should start right away, settings could be adjusted
later"). Supersedes the first study plan screen of [0079](0079-a-welcome-your-way-and-a-guided-first-card.md),
[0332](0332-first-study-plan.md) and [0370](0370-round-summary.md). Amends [0118](0118-translation-assistance-in-english.md)
on where an English interface says what Translation assistance is. The welcome, the gesture demonstration of
[0290](0290-a-hand-shows-the-gestures-on-the-first-card.md) and everything on Study and in Settings stay as they are.

After the first sign-in on a phone, Fluent showed a Study plan screen before the first card: 5, 10 or 20 new cards a
day, with Skip. Every learner had to pass it, and every learner who passed it without thinking got the same 10 that
Settings already starts with. The owner asked that studying start at once.

## Decision

- **The first sign-in opens the first card.** Sign in, Google and a passkey all land on Study, as a returning
  learner's sign-in does. The Study plan screen, its route `/your-way` and the setting that remembered it
  (`choicesMade`) are gone. A phone that has `choicesMade` saved leaves it behind when it loads, as it does for the other
  settings that no longer exist.
- **10 new cards a day, as before.** It is the value the screen preselected and the one Settings › Study starts with, so
  no learner studies a different amount than they did. The learner changes it in Settings › Study, where it already
  was, and a goal is never a wall (0057): Keep going is on the end of the round.
- **One quiet line after round one, where the screen used to say it.** The screen's only other message was, for a
  learner whose phone lists Portuguese or Spanish, where translations are. In Portuguese, Spanish and French
  interfaces Translate is on every card's back already. In an English interface it waits for Translation assistance
  (0118), so nothing else would have told that learner it exists. At the end of the first round, in an English
  interface with Translation assistance off, on a phone that lists Portuguese or Spanish, the round summary shows
  "See each meaning in your language." with a link to Settings › Explanations, once per phone (`assistanceNoted`, with
  the other once-only notes in the phone's prompts). It waits for a summary with no other offer on it, so it never
  sits under Add to Home Screen, Sign in again or a backup. Nothing is asked before the first card.
- **The counters `yourWay.chosen` and `yourWay.skipped` stop.** Their notes stay in Admin › Usage, marked as ended,
  for the days older phones still send them.

## Why this way

- Asking for a setting before showing the product is the opposite of "settings later". The default is the one most
  learners kept, and the choice costs nothing to change.
- The one thing the screen did that nothing else does gets a quieter place, shown when help is useful (after real
  cards) and not before the first one. A switch in Settings that the learner never meets is the harm this avoids.
- A passkey offer and any other first-use prompt must not stand between sign-in and the first card either.

## Consequences

- Someone who would have chosen 5 meets 10 on the first day and changes it in Settings › Study. Someone who would
  have chosen 20 does too. Neither is stopped by it: the plan counts the cards, and Keep going or the next day's plan
  adjusts.
- The note that 20 a day brings more reviews in the days ahead is no longer on screen. Settings › New cards per day
  still says that Keep going is there while new cards remain, and Progress suggests another number when the learner's
  own results call for it (0023, 0065).
- Tests that waited for `/your-way` now wait for the first card. R357 (the daily goal moved by a line when the
  language changed) left the register with the screen it guarded, since nothing of that screen remains to test. R328
  interrupted a slide from that screen and now interrupts the slide back from Settings › Study; R151 keeps its test, as
  a new account still opens at once.
- Mockup 29 and its renders are removed. The Study plan review of 0332 stays as the record of that decision.
