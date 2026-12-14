# 0020 What each swipe did rises from its side and fades

**Status.** Amended by [0111](0111-a-counter-for-each-gesture.md): the label flies into its count at the top.

**Decision.** After a card is rated or hidden, a short label naming what happened rises from the side the card went
to and fades in about a second, the way coins rise in a phone game when a goal is reached. It is on by default;
Settings › Study › "Show what each swipe did" turns it off. Amends [0012](0012-gestures.md).

**What it shows.** The action of the swipe layout for that direction, never a fixed word per direction: with Recalled
moved to the left, a left swipe shows Recalled. The Review sheet and the keyboard show the same label from the side
their action lives on, so the layout keeps being taught. Ratings show their name (Effortless, Recalled, Really hard);
Hide shows "Card hidden". The icon is the one the dragged card shows for that action.

**How it looks.** The label uses the app's own type (row size, weight 700) in a pill of the surface colour, see-through
with a light wash of the action's tone and a hairline ring. Each action has a tone token in `tokens.css`, a Day and a
Night value, each at 4.5:1 or more against the surface:

| Action | Day | Night |
| --- | --- | --- |
| Effortless | `#1a7a55` | `#6fd6a6` |
| Recalled | `#4050c0` (the accent text) | `#a9b6fd` |
| Really hard | `#b4530b` | `#ffb371` |
| Hide | `#535a6c` (secondary ink) | `#bebec6` |

The word is always there, so the colour is never the only cue.

**Where.** Inside the empty band of the next card's question face, between the expression's player and Show meaning:
left and right at the card's edges, up in the upper part of the band, down in the lower part. It never covers the
expression or a control, and it ignores touches.

**Motion.** It pops in (scale 0.88 to 1.04), drifts a few points left and right while it rises about 76 points, and
fades out, in 950 ms; quick swipes each get their own label, four at most. Only transform and opacity animate. With
reduced motion it appears where it is and fades, without moving. It is hidden from screen readers, because the Undo
toast already announces the result.

**Why a switch.** Feedback that delights in the first sessions can tire later. Usage statistics count
`feedback.turnedOff` and `feedback.turnedOn`, so the owner can see whether learners keep it.

**Assumptions to confirm.** The timing (950 ms), the rise and the four tones, after use on a real iPhone and Android
phone.
