# 0030 Study card: two grades, flip to reveal, visible buttons

**Status.** Accepted, built in [0052](0052-two-grade-card-as-built.md); its front-face rules are superseded by
[0059](0059-card-turns-both-ways.md). Supersedes the rating and swipe parts of [0012](0012-gestures.md) and the
four-direction table in the requirements. Keeps [0021](0021-card-turns-over.md) (the card turns over).

**Context.** On a real iPhone the four-direction swipes were hard to discover and easy to trigger by mistake.
Three grades and a gesture guide with arrows were more than learners needed.

**Decision.**

- **Two grades.** Knew it (FSRS Good) and Missed it (FSRS Again). No Effortless and no Really hard.
- **Front.** A tap, or a sideways swipe in either direction, turns the card over. It never rates.
- **Back.** Swipe left: Missed it. Swipe right: Knew it.
- **Hide** is a button, not a gesture. It gives no rating and can be undone in the Library.
- **No vertical gestures.** Up and down do nothing on the card, so they never clash with scrolling.
- **Visible buttons.** Knew it and Missed it are always on screen on the back, so swipes are a shortcut, not the
  only way.
- **Hints, not a tutorial.** The arrow guide goes. Short hints appear in context, for example on the first back face.
- Undo, keyboard keys and the swipe layout rule (every gesture has a button and a key) stay
  ([AGENTS.md](../../AGENTS.md)).

**Consequences.** The swipe layout setting shrinks to left and right on the back. Scheduling keeps FSRS-6
([0035](0035-fsrs-on-the-phone.md)) with grades 1 and 3 only. Progress counts Knew it as recalled. Existing ratings
stay valid. Browser tests and the regression tests for swipes must be rewritten with the change.
