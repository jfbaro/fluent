# 0071 Listen plays one long playlist that keeps its place, in blocks made while it plays

**Status.** Accepted, 13 December 2026. The owner approved the proposal "Ouvir como uma playlist longa para dirigir"
and chose the hardest expressions first. Changes [0050](0050-listen-on-the-phone.md) (the list, its order and the
saved place) and [0051](0051-listen-plays-one-recording.md) (what is prepared before the first sound, the closing,
delivery and memory). Amended by [0099](0099-listen-plays-missed-expressions-then-the-whole-catalog.md): a pass is
the missed expressions not heard since, then the whole catalog; Shuffle; a new saved place; downloads ahead capped at
about an hour.

**Context.** The owner wants to listen on a 30 to 40 minute drive to every expression they have trouble
remembering, possibly hundreds, pick up where they stopped, hear new misses join, and be able to start again. Two
things stood in the way:

- The list had at most 10 expressions, easiest first.
- Nothing played until the whole list was ready. Before the first sound the phone downloaded every narration line
  of the interface language (71 files, about 1.8 MB) and three clips per expression, checked and decoded all of
  them, and joined them into one recording. For the owner's list of 9 that was 98 files and about 2.5 MB, three at a
  time through the service worker. The progress counted only finished expressions and the files came in digest
  order, so the screen sat at "Preparing 3 of 9".

**Decision.**

- **The playlist.** Every visible catalog card with a recent miss, by the measure of 0050, hardest first, with no
  cap. Listen still opens after 5. One time through the playlist is a pass.
- **Its place.** The phone keeps the place of the pass in meta `listenPass`: the cards already passed, the one
  playing and when. Opening Listen again builds the pass from it: the passed cards stay passed and the rest are
  ranked again as of now, so expressions missed since then join by how hard they are and ones no longer missed
  leave. The expression that was playing comes first. Listen shows "Paused at expression 12 of 87" with Resume and
  Start from the beginning. The old `listenCheckpoint` is deleted.
- **No end.** At the end of a pass Listen says how many expressions were heard (1 to 30, as recorded), plays the
  finish sound, then starts the next pass with "Let's listen to the list again". Next on the last expression goes
  to the next pass at once. Only Pause or leaving Listen stops it. The list sheet marks the expressions passed in
  this pass and opens at the one playing.
- **Blocks.** The player no longer joins the whole list into one recording. The first block is the opening and the
  first expression. Each later block holds 6 expressions, about 2.5 to 3 minutes. While a block plays, the phone
  prepares and joins the next one and gives it its address, and the player switches to it inside the silent beat
  that ends the block, or at `ended`. The rest of 0051 holds within a block: one `<audio>` element, no media seek,
  a rebuild from the sample it starts at, the refusal retries (R33, R34, R49, R58).
- **First sound.** The Listen screen prepares the first block as soon as it opens: the opening lines and one
  expression, about 10 files (about 200 KB in Portuguese). Play then starts at once; the button says "Preparing
  audio…" only while those files are still coming.
- **Downloading ahead.** After the first sound the phone downloads the narration lines a pass can say (62) as one
  set, then the next expressions in groups of 10, each group in digest order, two files at a time. It always keeps
  up to 20 expressions ahead; beyond that only off mobile data, or on it when the learner allowed mobile data for
  downloads in Advanced. Files go through the service worker, which checks and keeps them, so a pass plays with no
  network as far as it was downloaded. Only the blocks around the playing one stay decoded.
- **Problems while playing.** An expression whose recordings fail moves to the end of the pass, and leaves it if it
  fails again. With no connection and the next expression not on the phone, the player pauses and says "Connect to
  the internet to keep listening."; Play tries again.
- **Narration.** The landmarks are "five left", "three left" and "the last one" of a pass that has at least 12, 7
  or 3 expressions. "We'll save the hardest ones for last", "halfway", "now for the hardest ones", the hello and the
  goodbyes are no longer said. Those 9 recorded lines stay in the recording script and in the published indexes, so
  this change needs no new recordings and no new download of the indexes; the player does not fetch them.
- **Counts (0064).** `listen.started`: passes the learner started from the first expression (a new pass, or Start
  from the beginning). `listen.resumed`: visits that continued a pass from its place. `listen.finished`: passes
  played to their last expression. Automatic passes count only as finished.
- **Privacy.** Unchanged in substance. The only requests are for immutable files, in groups in digest order, never
  in playing order; no position, count or order leaves the phone.

**Consequences.**

- A first pass starts after about 10 files instead of about 100, and the rest downloads while it plays. This is
  estimated from file counts and sizes; it has not been timed on a phone yet.
- Memory stays about the same for a playlist of 10 or 300: two joined blocks of about 3 minutes (about 9 MB each at
  24 kHz) and the decoded recordings of about 13 expressions, about 30 MB at most. Estimated, not measured.
- Data: about 78 KB per expression in Portuguese, so a pass of 80 downloads about 6 MB once, plus the narration
  (about 1.5 MB) once per language. Later passes come from the phone.
- Risk: the switch between blocks with the screen locked on a physical iPhone (Safari and the Home Screen app), with
  Bluetooth, CarPlay and directions apps. The owner checks it on staging before production. If a switch fails
  there, the fallback is larger blocks (10 to 15 minutes): fewer switches, for more memory and a longer first
  block.
