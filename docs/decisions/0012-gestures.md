# 0012 Gesture guide, swipe layout, edge swipe back and haptics

**Status.** Accepted, amended by [0020](0020-swipe-result.md). The ratings, the four swipe directions and the
gesture guide are superseded by [0030](0030-two-grade-study-card.md) once it is built.

**Decision.**
- **Gesture guide.** The first card a learner ever sees opens a guide: faint arrows float over the card and drift
  toward their direction, each naming its action, above a panel with "Swipe to review" and Got it. The card's
  content steps back while it is open. It replays from the study menu and Settings › Swipe guide.
- **Swipe layout.** Settings › Swipe guide assigns an action to each direction. A layout is always one action per
  direction; choosing an action another direction holds swaps the two. Ratings need the answer face, Hide works
  on either face, wherever it sits. Keyboard keys and the Review sheet act on actions and ignore the layout.
  Stored in the learner's settings; reported in usage statistics as `left,right,up,down`.
- **Edge swipe back** in the installed iPhone app: a drag from the left 24 points pulls the screen right and shows
  the previous screen beneath; releasing past 35% of the width, or quickly, goes back. Not on the study screen,
  not in Android (system back gesture) and not in a Safari tab (Safari's own gesture).
- **Haptics.** One light tick when a dragged card crosses the commit distance: `navigator.vibrate` on Android, and
  on iPhone the system switch haptic (iOS 18 or later) through a hidden `<input type="checkbox" switch>`.

**Amends.** [0003](0003-mockups-are-the-visual-authority.md): mockup 04 shows the guide as a sheet; the guide is
now the overlay above, with the same title and button. "No arrow compass around the card" still holds for the
study screen itself; the guide is temporary and dismissed.

**Why.** The owner asked for a first-use ghost overlay and for learners to choose what each swipe does, with the
choice measured. Installed iPhone apps have no back gesture without this. The haptic confirms a commit without
looking.

**Measured.** `tests/browser/gestures.spec.ts` covers the guide, remapping, replay, the edge gesture and both
haptics, in Chrome and Safari. Real-device feel is not yet verified.
