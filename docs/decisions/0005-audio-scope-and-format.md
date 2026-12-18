# 0005 Audio scope and format

**Current scope.** The original provider and accent control are superseded by [0046](0046-recorded-voice.md)
and [0105](0105-no-accent-choice-before-uk-recordings.md). See
[0085](0085-catalog-v10-is-the-published-source.md) and [0092](0092-one-paid-run-for-english.md) for the
catalog and English run.

**Decision.**
- Every card gets three US clips: the expression, its English meaning and its English example.
- UK audio is parked. The Pronunciation screen keeps the US / UK control from the mockup; with no UK clips,
  playback uses US and the label beside the player shows the accent actually playing.
- Seed: lossless `wav_32000` from ElevenLabs `eleven_v4`. App delivery: mono MP3, 64 kbps, 32 kHz, two-pass
  loudness normalisation to -16 LUFS, named by the SHA-256 of the MP3 bytes (`/audio/<sha256>.mp3`).

**Replaces.** The audio spec v1 scope (expressions only, US and UK), its 128 kbps / 44.1 kHz delivery format,
its `{id}-us.mp3` file names and its single-pass `loudnorm`.

**Numbers for v8.1.0** (`npm run audio:plan`): 7,653 clips, 428,413 characters. About 313 MB of app audio at
64 kbps, which fits the 500 MB offline target. At 128 kbps it would be about 626 MB and would not.

**Cost.** ElevenLabs lists Starter with 30,000 credits a month, Creator with 121,000 and Pro with 600,000.
The full run fits one month of Pro, or about four months of Creator. Run the 30-clip sample first.

**Why.** The owner asked for audio on the meaning and the example. Content-addressed names are what the
offline cache verifies and reuses. The bitrate is the one that fits the storage budget with clear speech.
