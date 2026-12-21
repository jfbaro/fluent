# 0464 Drag from any button on the study card

Accepted on 21 December 2026. Amends the gesture rule in [0118](0118-translation-assistance-in-english.md)
and extends 0323 and 0423 at the owner's request.
Keeps 0072, 0130, 0163, 0176, 0186 and 0424.
Amended by 0470: the card no longer pans natively, so there is no native pan to preserve.

A thumb can land on Play, Translate, Usage or a rating before moving the
card. The pronunciation wave already allowed this. Other buttons left
parts of the card stuck. A short diagonal could also play the sound when
the learner moved back to the start.

Let the existing swipe follow one contact from anywhere on the live card.
Wait for release. Within the usual ten point tolerance the button keeps
its own click, even after a pause. Once the finger leaves that area,
discard the click even if the direction is still unclear, the finger
returns, or the gesture stops. Only the existing distance, speed and
direction rules can commit a swipe. A second finger or a lost window
cancels the contact. Keep keyboard and screen reader activation.

Preserve native panning, zoom, Reduce Motion and all four assignments.
On a face that needs to scroll, vertical motion still reads the text.
Do not add a timer, a second recogniser or layout work during a drag.
R469 checks the four directions. R470 checks the return and a fresh tap.
R472 checks a tap, a reversed drag, a completed swipe and Undo from Translate.
