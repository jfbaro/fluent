# 0006 The device voice plays until a recorded clip exists

**Status.** Accepted, amended by [0092](0092-one-paid-run-for-english.md): every catalog card has a recording of its
expression.

**Decision.** When a card has no published recording for a slot, the play button uses the phone's built-in
English (US) voice through the Web Speech API. A published recording always wins. No network or server
synthesis is involved, so it works offline.

**Replaces.** The v7 rule that only reviewed recordings may play and unavailable play buttons are hidden.

**Why.** The mockups show play buttons for the expression, the meaning and the example on every card, and the
owner wants audio now. Recordings need the ElevenLabs run (decision 0005), which is a separate, paid step.

**Revisit** once all clips are published: the fallback can then be removed or kept for personal expressions.
