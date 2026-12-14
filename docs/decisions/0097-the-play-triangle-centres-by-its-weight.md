# 0097 The play triangle centres by its weight

**Status.** Accepted. Recorded on 14 December 2026.

**Context.** The owner saw that the triangle in the play button was not centred. On the study card it sat 1.9 pt
right of the circle's middle: 24 pt of circle to its left and 16 pt to its right. The play icon (`Icon.svelte`) was
already drawn a little right of its box's middle, as a play triangle must be, and four buttons pushed it right
again with 2 or 3 pt of padding: the study card and the Pronunciation sample (`AudioRow.svelte`), the meaning and
example buttons (`MiniPlay.svelte`) and the welcome's card. The two corrections added up. Listen's player, which
added none, was 0.7 pt right.

A triangle centred by its box looks pushed to the left, because its tip is thin and most of its area is near its
flat side. The eye centres it by its weight: the usual rule is to put the triangle's centroid on the circle's
middle ([Bjango, Formulas for optical adjustments](https://bjango.com/articles/opticaladjustments/)).

**Decision.**

- The play icon is drawn with its centre of mass on the middle of its 24 unit box (the path starts at x 7.56, not
  8). Its box sits 1.9 units right of the middle, as it should.
- No button moves the icon. The padding on the four buttons is gone, so one drawing is right in every circle, at
  every size. Pause is symmetric and needs nothing.
- A browser test fills each play triangle again from its own path and checks that its weight is within a quarter of
  a pixel of its circle's middle on the welcome, the study card, the Pronunciation sample, the meaning and example
  buttons and Listen's player (R102, `tests/browser/layout.spec.ts`).

**Consequences.**

- Every play triangle moves left by 1.3 to 1.9 pt in its circle (0.7 pt in Listen's player). The renders of the study
  card, the welcome, Listen and the install screenshots change with it.
- A new play button in a circle needs no nudge of its own. One that adds one fails R102.
