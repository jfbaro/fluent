# Catalog

The published catalog is `content/catalog/catalog.csv` (decision [0084](../decisions/0084-catalog-v10-is-the-published-source.md)),
in UTF-8 with BOM and CRLF line endings, 21 columns. Its name carries no version: Git keeps the earlier ones.

| Columns used by the app | Meaning |
| --- | --- |
| `id` | Stable sense ID, `en-` plus 16 hex digits. Never change or reuse one. |
| `term` | The English expression |
| `meaning_en`, `example` | English meaning and example |
| `meaning_pt`, `meaning_es`, `meaning_fr`, `example_pt`, `example_es`, `example_fr` | Translations |
| `category`, `priority`, `anki_tier`, `note`, `ipa_us` | Grouping, introduction order, tier, usage note, US IPA |
| `difficulty` | `basic`, `medium`, `difficult` or `very difficult`: which learners meet the card as a new one (decision 0082) |
| `editorial_track` | The card's topic: `general_professional`, `specialized_industry` or `specialized_business_legal` (decision 0082) |
| `audio_text_us`, `audio_text_uk` | Text the audio tool reads aloud for the expression |

`workplace_register` and `ipa_uk` are kept for editing and not published.

New cards come at the learner's level and from the topics they chose (decision 0082), priority 1 first.

## Changing content

1. Edit the CSV (keep the encoding and line endings).
2. `npm run content` validates it: unique IDs and terms, every required field present in all four languages.
3. `npm run deploy`. Only changed shards are downloaded by phones.
4. If an expression, meaning or example text changed, or a row was added or removed, run the audio `generate`,
   `check` and `master` steps ([run book](../audio/audio-pipeline-spec.md#7-run-book-owners-mac)); only those clips
   are re-created. Run `master` even when nothing can be recorded yet: it takes the clips that say old words out of
   the manifests, and the phone's own voice reads those lines meanwhile (decision 0085).

A new row's ID is `en-` plus the first 16 hex digits of the SHA-256 of its term, as written when the row is added.
355 rows that came with v10 have other IDs, from the working files they were written in; they are unique and stay.

## Common idioms

`content/catalog/common-idioms.csv` lists well-known English idioms and the card that teaches each one (decision
0042). A unit test fails if any of them has no card. When you find a common idiom that is missing, add its card and
a line to that list in the same change.

Removing a row retires the card for everyone; learners keep their local history for it but it no longer
appears. Prefer fixing a row over deleting and re-adding it.
