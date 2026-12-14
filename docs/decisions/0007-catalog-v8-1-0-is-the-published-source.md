# 0007 `candidates-v8.1.0.csv` is the published catalog

**Status.** Superseded by [0085](0085-catalog-v10-is-the-published-source.md), 13 December 2026.

**Decision.** `content/catalog/candidates-v8.1.0.csv` (2,551 rows, 36 columns) is the single source for published
text. `npm run build` validates it and turns it into immutable shards: one English catalog and one shard per
translation language. Editing happens in the CSV and reaches learners with `npm run deploy`. The admin shows
the published catalog read-only.

**Checks run on 12 December 2026.** No duplicate IDs or terms; meaning and example present in all four languages
for every row; 1,498 rows with a separate UK pronunciation. 2,172 of the 2,189 v7.3.1 IDs carry over and 379
are new. No learner has history yet, so the 17 retired IDs need no migration.

**Rules.** Never change an existing ID. A card's ID is its identity in every learner's local history.
