# 0234 Copy saved progress before accepting new writes

**Accepted.** Amends 0001, 0043, 0114 and 0143. Refines section 15 of the scale assessment in #140.

An empty store and a request to resend would strand someone who lost a phone or turned off
automatic saving. Give each account a SQLite Durable Object. Freeze the legacy D1 sequence
before copying. Copy in order with the original ids, check the values in SQLite and record
the verified boundary. A failed copy resumes without serving an empty history. Keep every
source row for at least 30 days after verification, longer if the move is incomplete. Keep
using this store during a rollback. D1 alone cannot know about later saves.

Only the learner's own sync route reads answers. The store counts uploads and commits a
verified checkpoint and its covered deletes in one transaction. A small weekly slice may
take several saves to catch up after a long absence. Keep the old cursor id at the boundary.
A phone behind it reads the checkpoint before newer batches.

Queue account removal in the transaction that removes its D1 row. Repeat the private purge
until it succeeds. Allow staging's outside check to reset only the fixed test learner with
its publish credential. No production reset route. This costs a binding on each site and
temporary double storage. It protects learners who never return to their original phone.
