# 0463 Reuse translation positions in the built app

Accepted on 21 December 2026. Extends [0192](0192-compact-release.md).
All four dictionaries and their keys stay readable in source. Only the chosen
translation loads (0083).

The issue editor would have taken the learner scripts past their limit.
The English dictionary already defines the order for every language.
In a production build, use that position for literal keys passed to the
imported translator. A screen can then refer to the same key many times
without shipping its name in each download. The translator also accepts
ordinary keys, including ones chosen while the learner uses the app.

Use the syntax tree and source edits from the existing Vite build. Skip a
module when another binding might use the same name. A build without that
support keeps the original calls and remains subject to the size check.
Tests cover every key, the order of the translations, a shadowed name and
unrelated strings. Adding keys in the middle of the dictionary can change
more file names. The new release takes effect only after verification.

Two pairs of local builds with the issue editor produced the same sizes
in either order. All learner scripts fell from 212,599 to 210,991 bytes
gzip. Launch scripts including the largest translation fell from 121,726
to 121,552 bytes. No size limit changed.
