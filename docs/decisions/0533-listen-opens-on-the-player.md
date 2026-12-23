# 0533 Listen opens on its player, silent, where it stopped

Accepted on 22 December 2026, at the owner's request, and built in #413. Amends [0144](0144-listen-shows-its-choices-on-first-use-only.md)
and [0325](0325-ready-to-listen.md), whose first screen and return screen go away, and
[0521](0521-listen-time-in-the-top-bar.md) on what the top bar holds. Keeps the guarantees of
[0161](0161-listen-preparation-and-restart.md) and [0427](0427-listen-place-and-recall.md).

Listening took two screens: one that listed choices or offered Resume, then the player. For someone who listens every
day the first one only stood in the way.

## Decision

- **Listen is the player.** The tab opens it with the pass ready: the saved expression and its place, or, before
  anything has played, one sentence on how it works. The choices screen, the return screen and the route
  `/listen/player` are gone; an old link to it opens Listen. The rule that opens Listen after five missed expressions
  keeps its own screen, and so does a language without recordings.
- **Silent until Play.** Opening it, coming back from Settings, opening the app there and getting the network back
  prepare the list and the first recording, and nothing more. Until Play there is no sound, cue or countdown, nothing
  counts as listened, and the saved place does not move. Previous, Next and the list choose where it starts.
- **The saved place changes only when a recording of the pass sounds** (0161), whichever way it started. Start from the
  beginning is a second button on the card, and in the list.
- **Play when opened** is a switch at the top of Settings › Listen, off at first. When on, a tap on Listen's tab opens
  it already playing from where it stopped, one tap less. Only that tap does it: an app that opens on Listen by itself,
  Back, Settings and the network never start sound. The choice stays on this phone and is counted as the other choices
  of Settings are. Since [0551](0551-study-pronunciation-and-listen-follow-the-account.md) it follows the account.
- **The top bar** has Shuffle, the list and the way to Settings › Listen beside the time of 0521. It has no Back:
  Listen is a tab, and its tabs stay below. The number of expressions and their total time moved to the list.
- **A failure is explained on the card**, with Play still there. Fluent prepares again when the network returns and waits
  for Play.

## Why this way

- An iPhone lets a page play sound only from a tap, and only on the element that tap touched. Play, and the tab when
  the switch is on, touch the player's own `<audio>` element at once. The recording may come a moment later, on that same
  element. If the phone still refuses, the player pauses and says to tap Play.
- With one screen there is no slide between Play and the sound, so the jump that R510 fixed cannot come back.
- Leaving Listen still stops it (0071). The player keeps what it shows until its screen is gone, so nothing blanks
  during the change of tab.

## Not chosen

- Playing on every opening when the switch is on. The phone would refuse the sound without a tap, and an app reopened in
  a meeting should not speak.
- A question the first time ("play now or later?"). It is one more screen, the thing this removes.
- Keeping the four choices on the player. Speed and time to think are there already; guidance and order are in
  Settings, one tap away.

## Verification

`listen.spec.ts` proves the promises C-LISTEN-12 (silent until Play) and C-LISTEN-13 (Play when opened): opening,
reopening and reconnecting call `play()` zero times and leave the place and the counters alone; one tap, or several fast
ones, starts one playback; leaving before the first sound cancels it.

Frames were measured in Chromium with the CPU 4 times slower, from the tap on Listen to a second after the sound, in Day
and Night. The slide to the player is gone, and with it the moving part of this path: 26 frames drawn in motion before,
3 now. Dropped frames went from 21 to between 10 and 14 on the first visit, and from 7 or 8 to 1 or 2 on a return. The
longest gap is unchanged on the first visit (150 to 180 ms, while Listen's code loads and nothing moves) and shorter on a
return (67 to 50 ms, once 67). With Reduce Motion the result is the same or better.

A real phone has not been used: the tap that
unlocks sound on an iPhone, the lock screen and Android's installed app wait for the phone test.
