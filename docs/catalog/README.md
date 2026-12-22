# Catalog

The source for the next build is `content/catalog/catalog.csv` (decision [0085](../decisions/0085-catalog-v10-is-the-published-source.md)),
in UTF-8 with BOM and CRLF line endings, 21 columns. Its name carries no version: Git keeps the earlier ones.

| Catalog columns | Meaning |
| --- | --- |
| `id` | Stable sense ID, `en-` plus 16 hex digits. Never change or reuse one. |
| `term` | The English expression |
| `meaning_en`, `example` | English meaning and example |
| `meaning_pt`, `meaning_es`, `meaning_fr`, `example_pt`, `example_es`, `example_fr` | Translations |
| `category`, `priority`, `anki_tier`, `note`, `ipa_us` | Grouping, introduction order, tier, usage note, US IPA |
| `difficulty` | `basic`, `medium`, `difficult` or `very difficult`: which learners meet the card as a new one (decision 0082) |
| `editorial_track` | The card's topic: `general_professional`, `specialized_industry` or `specialized_business_legal` (decision 0082) |
| `audio_text_us`, `audio_text_uk` | The recording tool reads the US text. The UK text is reserved |

`workplace_register` and `ipa_uk` are kept for editing and not published.

The daily plan uses the learner's level and selected topics, priority 1 first.
Above Basic it omits new Basic cards. Reviews continue. Voluntary rounds can
reach other topics and the remaining Basic cards (0082, 0148, 0189).

## Changing content

1. Edit the CSV (keep the encoding and line endings).
2. `npm run content` validates it: unique IDs and terms, every required field present in all four languages.
3. For any changed or new spoken line, follow the [audio run book](../audio/audio-pipeline-spec.md#7-run-book-owners-mac).
   Run `master` even when a line cannot yet be recorded or a card was retired.
   This removes obsolete clips from the manifests. Only Study can use device speech for an unrecorded slot.
4. Check the manifests and rebuild the content. Include catalog and manifest changes together
   in the pull request. Keep recordings outside Git (0146).
5. Run `npm run test:catalog`. It checks in both browsers that every word still fits a line. The other browser tests
   use their own fixed copy, `tests/fixtures/catalog.csv`, so leave that one alone ([0512](../decisions/0512-fixed-test-catalog.md)).
6. Follow the [release procedure](../operations/deploy.md#routine-release). Full must pass on
   the exact main commit before staging. Phones reuse unchanged verified files.

A new row's ID is `en-` plus the first 16 hex digits of the SHA-256 of its term, as written when the row is added.
355 rows that came with v10 have other IDs, from the working files they were written in; they are unique and stay.

## Common idioms

`content/catalog/common-idioms.csv` lists well-known English idioms and the card that teaches each one (decision
0042). A unit test fails if any of them has no card. When you find a common idiom that is missing, add its card and
a line to that list in the same change.

Removing a row retires the card for everyone; learners keep their local history for it but it no longer
appears. Prefer fixing a row over deleting and re-adding it.
