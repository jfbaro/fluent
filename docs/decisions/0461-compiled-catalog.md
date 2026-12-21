# 0461 Prepare the catalog at build time

**Accepted 21 December 2026.** Extends [0223](0223-example-emphasis.md) and
[0455](0455-smaller-launch.md). See the [measurements](../quality/catalog-aot.md).

All phones used to repeat the same typography, expression matching and
Library sort. Do that work once, before hashing the files. Match the final
English sentence and store the two UTF-16 offsets used by JavaScript.
Fail the build if any published example has no match. The phone displays
the original text with emphasis on the first render. The matcher and its
exceptions stay in the catalog tool.

Keep editorial order and stable IDs. Write the three sets of translations
in that order, saving three copies of every ID. Put a digest of the ordered
IDs in the catalog and each translated file. The page checks the language,
schema, digest and length before using positions. On failure it keeps the
English text and can retry. Only the page interprets these files. Each page
loads its own verified release, including the matching reader. Rolling back
restores the previous reader and data together. The service worker, audio
indexes, saved progress and account database keep their existing formats.

Store Library order separately as positions. Mark the few cards that need
more than lowercasing for search. Prepare keys while reading the list at idle
time or when Library first opens. This keeps work off the first keystroke.
Use the same comparator for personal expressions and merge them on the phone.
Learner text still needs full punctuation and accent handling there.

The English catalog grows. The reduction in translation size more than
covers that cost. Existing installations fetch the changed files once during
an update. Keep the full-catalog comparison with the source, the offline
language test and the existing size limits. If the balance changes, remove
the derived fields and their readers together in a new release. No stored
learner data needs conversion.
