# 0117 Keep private starts off

**Status.** Accepted. Recorded on 14 December 2026. Changes the default in the requirements' Add an expression, and adds a pointer to the official card. Amended by [0114](0114-progress-is-kept-in-the-learners-account.md): "stays on the phone" now means "never sent to the editor"; a private expression is also in the learner's own account copy, and the line under the switch says so. Amended by [0132](0132-sharing-with-the-editor-asks-first.md): Save asks before it shares, and the editor no longer sees who sent an expression. Amended by [0137](0137-library-and-progress-say-what-they-mean.md): a saved expression can be edited; where it went does not change.

**Context.** Add expression has a Keep private switch. On, the expression stays on the phone. Off, its term, meaning
and meaning language go to the editor, who may add it to the catalog for everyone; the private note never leaves
the phone ([0002](0002-learning-history-stays-on-the-device.md)). The switch started on. The owner asked for it to
start off, so that expressions learners add are offered to the editor unless they choose to keep them.

**Decision.**

- **Off when the screen opens.** A new expression starts with Keep private off. A draft kept while the learner looks
  at a suggested match and comes back keeps whatever the learner chose.
- **The line under the switch says what may happen, without promising.** Off, it reads "Sent to the editor. If it
  meets Fluent's standards, it joins the official list with translations, examples and audio, and its page will
  tell you. The editor never sees your private note." On, "Only you see it. It's never sent to the editor." (first
  written "Saved only on this device.", changed by 0114 because the learner's own account holds a copy). Written naturally in English,
  Portuguese, Spanish and French. The editor decides: an expression joins the catalog only when the editor adds it
  with translations and examples, records its audio and publishes a release.
- **Its page tells the learner.** The status (Queued, With editor, Accepted, Not accepted) already shows on the
  expression's page. Once a release brings a catalog card with the same words (compared as search compares them),
  a shared expression's page adds "Now in Fluent", thanks the learner, says the official card has translations,
  examples and audio and that they can delete theirs, with See the official card. Nothing is deleted or merged for
  them; their own card, review history and note stay until they delete it. A private expression shows no pointer.
- **What is sent does not change.** Term, meaning and meaning language only, as in 0002. Notes, ratings and progress
  never go with it.

**Consequences.** More expressions reach Submissions in the admin, including some without a meaning. A learner who
wants one kept to the phone switches it on before Save; deleting an expression the editor has not decided on yet withdraws it.
The test helper `addExpression` switches Keep private on for a private expression, as before it switched it off for a
shared one.

The Day mockup of Add expression still shows the switch on; this record overrides it, and the render beside it shows
the switch off.
