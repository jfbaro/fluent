# 0042 The catalog covers the common English idioms

**Status.** Accepted. Recorded on 13 December 2026. Amended by [0085](0085-catalog-v10-is-the-published-source.md) (the
idioms the audit list keeps) and [0440](0440-every-card-earns-its-place.md) (37 school and personal-life idioms leave,
the list holds 326).

**Context.** The owner asked for "tit for tat" and found it missing. The catalog grew from business and
workplace batches, so it had only about 100 general idioms and lacked many that every learner meets early, such as
"a piece of cake", "break the ice" and "under the weather". A list that misses those looks weak, whatever else it
has.

**Decision.**

- The catalog must teach the well-known English idioms, not only workplace language.
- We checked it against 385 idioms that appear in standard idiom dictionaries and common "most used idioms"
  lists. 167 were missing and are now added, with a meaning, an example and Portuguese, Spanish and French versions
  of both, in the same style as the existing rows.
- `content/catalog/common-idioms.csv` records each audited idiom and the card that teaches it. A unit test fails
  if any of them has no card. A missing idiom found later gets its card and a line in that file in the same change.
- Variants share one card: "take it with a pinch of salt" is taught by "take something with a grain of salt", and
  "not see the wood for the trees" by "miss the forest for the trees".
- Left out on purpose: "go Dutch" (can read as a slur on a nationality), "spill the tea" (short-lived slang) and
  "a penny saved is a penny earned" (old-fashioned and rare in speech).

**Consequences.** The catalog has 167 more cards. Simple, everyday idioms get priority 2, so learners who already
study the workplace cards are not flooded. Their IPA and audio are still to come, like other recent rows.
