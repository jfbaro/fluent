# 0252 Write local release files safely

Accepted on 18 December 2026. Extends [0039](0039-immutable-releases.md) and
[0205](0205-full-repository-security.md).

The builder checked a key and then wrote it, even when the object already
existed. Create each object exclusively. Reuse matching bytes without a
write and stop on a collision. Keep the remote publication checks.

Read optional state directly, accept only a missing file as empty and
refuse symbolic links. Replace local deployment records, Wrangler settings
and watcher state by renaming a completed private file. Preserve existing
development keys and append only missing settings. This needs a temporary
file in the same directory. A failed write leaves the previous copy available.

During an update rehearsal the old checkout owns the test keys. Read
that file directly using the base directory supplied by the rehearsal.
Wrangler still sees the same keys through its link. This keeps the
signed-in phone working without relaxing the rule for unrelated files.
