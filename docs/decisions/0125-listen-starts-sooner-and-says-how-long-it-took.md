# 0125 Listen's first sound comes sooner, and the app now times it

**Status.** Accepted, 15 December 2026. Amends [0064](0064-more-usage-statistics-and-listen-counts.md) and
[0071](0071-listen-plays-one-long-playlist.md).

**Context.** On staging (generation 22) the owner felt a delay between pressing Play and hearing sound, on a card and
in Listen, and no number said where it came from. Measured in Chrome on a laptop with no network: a recording already
on the phone starts in about 4 ms, one still to fetch in 20 to 80 ms, and Listen's first block in 50 to 100 ms. So the
app's own code is not slow in itself. What an iPhone adds (the audio element's start, a sleeping service worker, a
slower connection) could not be measured here, and the staging statistics held no Start time yet.

**Decision.**

- **Listen fetches the narration of its first block together with the first expression's recordings.** It waited for
  the expression's three recordings, and only then asked for the opening lines, so two rounds of fetching and decoding
  came one after the other. They now run side by side. A recording that cannot be fetched is still reported by the
  final preparation, as before.
- **Listen fetches what plays later after the first sound, not before it.** The narration set and the expressions
  ahead are fetched once the first block is playing, so nothing competes with it.
- **Listen times its start.** A new histogram, `listenStartMs`: Play my list (or Start from the beginning) to the
  first sound, in the same buckets idea as the card's `audioStartMs`. One number a start, with no card, list, text or
  position. It is kept while Listen is open, like Listen's counters (0064), and shown in Admin › Usage › Listen as
  "Start time".

**Not chosen.** Changing how a card's Play button works. Without a measurement on an iPhone, a guess at the audio
element, at Web Audio (which the silent switch mutes) or at warming the element ahead could make things worse, and
the card already has its own `audioStartMs` (Admin › Usage › Audio › Start time). The next step is those two numbers
from a phone with Share usage statistics on.

**Consequences.** Listen's first block is no slower than before and sooner when the recordings are not yet on the
phone. The admin gains one row. `listenStartMs` is a new field of the daily summary; the server adds it like the other
histograms.
