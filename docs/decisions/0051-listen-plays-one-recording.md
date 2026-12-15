# 0051 Listen plays one recording assembled on the phone, narrated in short recorded lines

**Status.** Accepted, 13 December 2026. Amended by [0071](0071-listen-plays-one-long-playlist.md): blocks made
while the pass plays instead of one recording prepared in advance, no closing goodbye, new delivery and memory figures.
Amended by [0099](0099-listen-plays-missed-expressions-then-the-whole-catalog.md): a new speed applies at once.
Amended by [0102](0102-the-lock-screen-names-the-expression.md): the lock screen names the expression playing, over the app icon. Adopts, with the changes below, the handoff's proposed 0028 (Listen
narration) and the playback part of its 0026.

**Context.** Listen (0050) must keep playing with the screen locked and the app in the background, where timers
stop and a page cannot start a new sound on its own. A wait of 10 seconds must stay 10 seconds at any speed. The
recordings are made once, outside the app ([0046](0046-recorded-voice.md) and `tools/audio`), and published as
immutable, content-addressed files.

**Decision.**

- **One recording.** On Play my list the phone fetches the list's clips and every narration line of the interface
  language through the service worker, checks each file's SHA-256, decodes it to 24 kHz mono and joins
  everything into one WAV in memory: sounds, speech and real silence. One `<audio>` element plays it, so the
  system sees one long recording that keeps going when the screen locks. The WAV is built when it starts playing,
  from the sample it starts at: moving within it (Skip intro, Hear meaning now) builds it again from that sample
  instead of a media seek, which some engines apply late or not at all. Only the playing recording is held in
  memory. Media Session gives the lock screen Play, Pause, Previous and Next, with neutral text ("Listen",
  "Fluent"), and is cleared when Listen ends.
- **Speed.** 0.5×, 0.75× or 1× with the browser's pitch-preserving playback rate. The silence is written longer by
  the same factor, so the wait is exact at every speed.
- **Choices.** Time to think (5, 10 or 15 s, default 10), speed and guidance are stored per account. A change while
  a list plays says "From the next expression" and takes effect at the next expression, as the handoff's timing
  example asks: the phone rebuilds the rest of the recording in the silent beat before it. Previous, Next, the list
  sheet, Hear meaning now and Skip intro move within the recording or rebuild it from that expression.
- **Narration.** Guided on the first list, Minimal afterwards unless the learner chose one. Guided adds short
  spoken guides, bridges and landmarks (halfway, three left, the last one); Minimal lets the sounds carry the
  sequence. A changed wait is announced once. The closing line says how many expressions were heard in full,
  counted from the recording's own position, never from timers. The cue IDs and texts are those of
  `content/audio/listen-prompts.csv`.
- **Sounds.** The five short cues (open, new expression, reveal, example, finish) are made on the phone from a few
  sine partials, so they cost no download and match in every language.
- **Delivery.** Listen recordings are optional objects of a release (`listen-<voice>-<locale>.<sha>.json` indexes and
  `/audio/<sha>.mp3` clips), never needed for the first card and never part of Full library. The first list in a
  language fetches its 71 narration lines and up to 30 clips (about 2 MB); later lists fetch only new clips, since
  every file is immutable and cached. Through the Worker that is about 100 requests for a learner's first list,
  which decision 0043's assessment covers for the first year; the static-assets change it describes applies here
  too when its trigger is reached.
- **Code size.** Listen's code is loaded when the learner opens Listen (16 KB compressed) and is part of the offline
  release, so it opens with no network. Only its copy (in `strings.ts`, like all copy) and the menu row load at
  launch. The size check now budgets the scripts that launch loads (115 KB) apart from all scripts (130 KB).
- **Voice.** Every index names its voice (`VOICE_ID`), so a second voice can be published beside the first.
- **Tests.** The browser tests publish short tones as recordings (`tools/audio/fixture-recordings.mjs`), with
  narration in English, Portuguese and Spanish and none in French, so every path runs without real recordings.

**Consequences.** A 10-expression list of about 3 minutes holds its decoded clips and the joined recording in memory
while it plays, about 20 MB, released when Listen ends. Starting a list waits for every file of the list, so the first list in a language takes
a few seconds on a slow connection, with progress and Cancel on screen. Background playback with navigation apps
(for example directions in Waze) is still to be checked on physical phones.
