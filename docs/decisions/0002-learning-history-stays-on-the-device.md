# 0002 Learning history stays on the device

**Decision.** FSRS memory, ratings, review history, plans, progress, private expressions and notes live only
in the learner's IndexedDB. The server never receives them. Moving to another phone uses the checksummed
backup file from Account & backup.

**Replaces.** Cache spec section 11.2 (D1 progress sync with an outbox) and acceptance test A21.

**Why.** It is the owner's standing decision in the product guide and the mockup's Account & backup
screen says so to the learner ("Your progress and private notes stay on this device").

**What still reaches the server.** The account's email, sessions, and an expression the learner chose to share
with the editor (Keep private switched off): term, meaning and explanation language only.
