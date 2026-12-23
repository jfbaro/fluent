# 0501 Keep a screen readable as it changes

Accepted on 22 December 2026 and built in #395. Amends the motion in
[0118](0118-translation-assistance-in-english.md) and the preparation state in
[0161](0161-listen-preparation-and-restart.md). Clarifies
[0470](0470-the-card-moves-itself-and-comes-up-from-the-stack.md).

Frame recordings showed a blank Progress panel, a brief preparation screen in Listen, a disappearing
first-use form and an instruction to release a card that was already on its way back. A slow section
download left only the tabs. The admin briefly reported no accounts while reading the first page.

## Decision

- Pointer down can fetch a section's code. A tap can also start the first read for Progress or Listen.
  Keep the current screen while both finish, up to the existing single budget of `--dur-slow`. Switch
  as soon as they are ready. A newer tap or another navigation wins. A slower section shows its heading
  and loading status. Opening Study and starting the installed app never wait for these reads.
- Only that visit with the same account database and study revision may take the read, once. Browser
  history contains no report or pass. Calculate the report for the day on arrival. Show the first-day
  message of [0090](0090-progress-on-the-first-day.md) only when history confirms it applies.
- Listen reads verified indexes only after checking access. The screen selects the languages and starts
  preparing sound. A slow list, a retry or a restart still reports preparation. On return, show the
  available place while reading. The first Play keeps its choices and busy button through the slide.
  The next visit uses [0144](0144-listen-shows-its-choices-on-first-use-only.md) as before. The first
  tap still unlocks sound and the playing event still decides when to replace a saved place.
- A committed swipe keeps its label on the outgoing card. Clear it before reversing a declined or
  failed action. For in-place translation the outgoing words lift while readable. Swap opacity and
  visibility together at the same position after `--dur-fast`, then let the incoming words settle. Keep the same
  grid, unchanged lines, English audio controls and reduced motion.
- Admin shows a static panel and an accessible status while reading. People only shows a count, rows
  or a no-match message for an answered query. A new query invalidates an older one as soon as it
  changes, including the wait for the last keystroke. A failed read keeps the existing error handling.

## Verification

Exercise R501 through R507 and the existing motion, offline, audio, error and navigation journeys
in both engines. Compare the same recordings before and after, including a slow section and Reduce
Motion. Physical display behaviour still needs phone measurements under the
[performance protocol](../quality/performance-protocol.md).
