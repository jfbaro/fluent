# 0128 The first tap anywhere lets the phone play by itself

**Status.** Accepted, 15 December 2026. Amends [0059](0059-card-turns-both-ways.md) (Play
automatically).

**Context.** The owner switched both Play automatically options on, on an iPhone, and only the meaning played. An
iPhone plays a recording that no tap started only after a tap has played some sound on the same audio element. Fluent
played that moment of silence on the first tap, but only while Study was open. Turning the options on in Settings and
reaching Study through its tab are taps on other screens, so the first card arrived with no silence played, the phone
refused its expression, and it was not asked again for that card. The first tap on the card then turned it, and the
meaning played. Chrome in the tests does not refuse, which hid it.

**Decision.** With either Play automatically option on, the first tap, touch or click anywhere in the app plays the
moment of silence (the app's own window listener, not Study's). A recording that a tap starts, such as the preview in
Settings › Pronunciation, also counts as that first tap.

**Not chosen.** Asking again for the expression once the phone allows it: a tap on the card turns it, so the
expression would play over the meaning. Playing the silence on every tap: it is needed once.

**Consequences.** The first card's expression now plays when the learner comes to Study from another screen. When
Fluent opens straight on a card (no tap yet), the phone still refuses the first card's expression; iOS allows nothing
else. That card plays by its button, and every later card plays by itself. Regression R137.
