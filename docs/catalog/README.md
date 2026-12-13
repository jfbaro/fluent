# Catalog

The published catalog is `content/catalog/candidates-v8.1.0.csv` (decision 0007), in
UTF-8 with BOM and CRLF line endings, 36 columns.

| Columns used by the app | Meaning |
| --- | --- |
| `id` | Stable sense ID, `en-` plus 16 hex digits. Never change or reuse one. |
| `term` | The English expression |
| `meaning_en`, `example` | English meaning and example |
| `meaning_pt`, `meaning_es`, `meaning_fr`, `example_pt`, `example_es`, `example_fr` | Translations |
| `category`, `priority`, `anki_tier`, `note`, `ipa_us` | Grouping, introduction order, tier, usage note, US IPA |
| `audio_text_us`, `audio_text_uk` | Text the audio tool sends to ElevenLabs for the expression |

New cards are introduced in priority order (priority 1 first), then in file order.

## Changing content

1. Edit the CSV (keep the encoding and line endings).
2. `npm run content` validates it: unique IDs and terms, every required field present in all four languages.
3. `npm run deploy`. Only changed shards are downloaded by phones.
4. If an expression, meaning or example text changed, re-run the audio `generate` and `master` steps; only
   those clips are re-created.

A new row's ID is `en-` plus the first 16 hex digits of the SHA-256 of its term, as written when the row is added.

## Common idioms

`content/catalog/common-idioms.csv` lists well-known English idioms and the card that teaches each one (decision
0042). A unit test fails if any of them has no card. When you find a common idiom that is missing, add its card and
a line to that list in the same change.

Removing a row retires the card for everyone; learners keep their local history for it but it no longer
appears. Prefer fixing a row over deleting and re-adding it.
