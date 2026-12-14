-- Error counts without exception text (docs/decisions/0069): versions before it uploaded up to ten error messages
-- a day with their file and line, and an exception can hold a private note, an address or a sign-in detail. The
-- counters error.js and error.promise stay; the admin builds its error labels from them. Nothing deletes old
-- usage_days rows, so the stored text is removed here rather than left to age out.
UPDATE usage_days SET data = json_set(data, '$.errors', json('[]'))
WHERE json_array_length(data, '$.errors') > 0;
