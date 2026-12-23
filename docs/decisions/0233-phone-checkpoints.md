# 0233 A phone builds a checkpoint in parts

**Accepted.** Amends 0114 and 0115. Adopts the checkpoint in 0140 with two safeguards. Amended by [0518](0518-checkpoints-keep-every-miss.md): every miss stays, and the first 21 answers of each sampled day. Amended by [0590](0590-a-checkpoint-keeps-every-answer.md): every answer stays, and only a release that folds this way is offered a checkpoint.

A count cannot prove that a phone kept the right cards. After a complete save, offer it an
ordered slice of already saved changes older than 35 days and the previous checkpoint entries
they affect. The phone returns the positions of the changes to keep, tied to the old and new
cursor. This describes a checkpoint without uploading private text again. Verify every position
against the same saved rows before replacing those entries and removing that slice together.
An incomplete or late reply costs another try. No reply leaves the old answers in place.

Keep first answers for level, the first rating of the last five rated days and the last miss
for Listen, recent answers for Progress, every Undo, and the latest value or deletion of each
other item. Keep room for 20 late Undos per card, including the preceding schedule. This costs
more space than keeping just the last answer with its previous memory. Original phones keep all
their history. A new phone gets the retained history, then the newer batches.

Only checkpoint pages need format 2. Normal batches stay readable on older releases. A phone
that sees a newer format can still save and update. Advance its cursor only after the whole
checkpoint is merged. Interrupted pages can be read again. Keep the same database version.
Activate this with the learner store so there is only one server implementation.

The first local build pulled validation onto the launch path. Keeping ordering separate
brought launch back to 135.6 KB compressed, within its existing limit. All learner scripts
measured 203.0 KB, up from 202.5 KB. Allow 203.25 KB. The offline release is 5,193.8 KB.
