# 0470 The card moves itself, and the next card comes up from the stack

**Cancelled actions and first visits to a tab.** [0501](0501-continuous-screen-changes.md) proposes a change here.
A successful flight keeps its label.

**Accepted** on 21 December 2026. Retires the native pan of [0423](0423-study-in-layers.md) (PWA-01) and keeps its
early reveal. Amends [0072](0072-swipes-slide-away.md): the next card no longer fades in. Keeps
[0464](0464-drag-from-card-buttons.md): a drag can still start on any button of the card, which keeps its click
until the finger moves; only the native pan that 0464 preserved is gone.

On staging 34 the owner found the card's gesture unnatural on an iPhone and saw a lot of flicker. Filming every
frame of a touch swipe in Chrome showed three causes, all from 0423:

- The browser scrolled the card sideways while script drew its tilt. The two run on different clocks, so the
  card and its tilt drifted apart under the finger. At the release, script put the scroll back in the middle and
  moved the card by its own transform in the same instant. For about eight frames the next card stood off to the
  left, half hidden, then jumped into place.
- The next card faded in from transparent over a grey plate, so the plate and the card leaving showed through it.
- The copy that carries the old face away lost its swipe label and took a heavier shadow at the release.

0423 asked to retire the pan if a phone showed a problem. It is retired:

- Touch and mouse move the card the same way, as before 0423: one transform per frame from the pointer, with the
  tilt in the same write. A captured drag still blocks page scrolling. Long text keeps up and down for reading.
- The card beneath is a blank card the size of the live one, smaller and a step lower, so its edge shows at rest. A
  drag lifts it a little. Once the answer is saved, the live card takes the next face and comes up from exactly
  where that card lies, opaque the whole way. Nothing can show through it.
- The face that leaves keeps its label and its shadow until it is gone. Nothing changes on screen at the release.
- Undo sinks the card it replaces onto the stack, opaque, instead of fading it.
- Reduce Motion keeps its fades.

The same films showed one more flash outside Study: a section whose code loads on demand (0455) showed an empty
screen for a frame on its first visit. A tab now starts loading its section's code as the finger lands and switches
once it is there, or after a sheet's opening time at most, so a slow first download never makes the tap look ignored.

R480 checks that a touch drag moves the card itself and that no scroll container carries it. R481 checks that the
next card comes up opaque from the stack's pose. R482 checks that the leaving face keeps its label and shadow. R483 checks every frame of a first visit to Library and
Settings for an empty screen.
Clips of the same swipes before and after are in the pull request. A real iPhone still has to confirm the feel.
