# Pronunciation Audio Specification

**Version:** 2.0 · **Date:** 2026-12-12 · **Replaces:** Audio pipeline specification v1 (kept in `TRASH/superseded/`)
**Catalog:** `content/catalog/candidates-v8.1.0.csv` (2,551 entries)
**Engine:** ElevenLabs API, model `eleven_v4`
**Tool:** `tools/audio/generate_audio.py` (Python 3.9+ standard library, plus `ffmpeg` for mastering)

## 1. What changed from v1

| Topic | v1 | v2 |
| --- | --- | --- |
| Scope | Expression only, US and UK | Expression, English meaning and English example, US only. UK parked (decision 0005). |
| App format | MP3 128 kbps, resampled to 44.1 kHz | MP3 mono 64 kbps at the seed's native 32 kHz |
| Loudness | Single-pass `loudnorm` | Two-pass: measure, then apply with `linear=true` (accurate on sub-second clips) |
| File names | `{id}-us.mp3` | `<sha256 of MP3 bytes>.mp3`, served at `/audio/<sha256>.mp3` (Cache spec 3.2) |
| App wiring | `catalog-with-audio.csv`, Anki columns | `content/audio/audio-manifest.json`, turned into the release's audio index by `npm run build` |
| Plan sizing | Starter "75,000 characters" | ElevenLabs lists Starter at 30,000 credits a month. The v2 run needs about 430,000 (section 3). |
| Commands | One script with flags; Stage 2 re-entered Stage 1 when the API key was set | Three commands: `plan`, `generate`, `master` |

## 2. Two-stage mastering

1. **Seed (lossless).** `generate` downloads `wav_32000` (32 kHz, 16-bit PCM) per clip into `audio/seed/`, named
   `{id}-{slot}-{accent}.wav`. `audio/seed/seed_manifest.json` stores a SHA-256 of text, voice, model, format and
   voice settings, so a re-run bills only new or changed clips. Archive the seed (or its FLAC copy) in Google Drive.
   Never re-encode from MP3.
2. **App delivery.** `master` transcodes once from the seed: leading-silence trim at -55 dB, two-pass loudness
   normalisation to -16 LUFS with -1.5 dBTP, a 60 ms tail so the last consonant is never clipped on iOS, mono
   MP3 at 64 kbps and 32 kHz. Each file is named by the SHA-256 of its bytes in `audio/app/`. Identical audio
   collapses to one file. `--archive-flac` also writes bit-exact FLAC copies to `audio/seed-flac/`.

`audio/` is git-ignored. Published clips live in R2; the seed lives in Google Drive.

## 3. Scope and size for v8.1.0

`npm run audio:plan` on 12 December 2026:

| Slot | Clips | Characters |
| --- | ---: | ---: |
| Expression (with acronym and IPA overrides) | 2,551 | 37,732 |
| English meaning | 2,551 | 228,835 |
| English example | 2,551 | 161,846 |
| **Total** | **7,653** | **428,413** (about 450,000 with a 5% re-roll buffer) |

About 10.9 hours of speech: roughly 313 MB of app MP3 at 64 kbps (inside the 500 MB offline target) and about
2.5 GB of WAV seed (about half as FLAC).

**Plan.** ElevenLabs lists 30,000 credits a month on Starter, 121,000 on Creator and 600,000 on Pro. The full
run fits one month of Pro, or about four months of Creator. Confirm the credit cost per character of `eleven_v4`
on your account before the full run, and generate through the API, not the web interface.

## 4. Voice and settings

- One crisp General American voice from the Voice Library (educator, narration or news style). Set it in
  `ELEVENLABS_US_VOICE_ID`. For a later UK run, a Southern British voice in `ELEVENLABS_UK_VOICE_ID`.
- Locked request: `model_id: eleven_v4`, `language_code: en`, `seed: 42`,
  `voice_settings: { stability 0.72, similarity_boost 0.75, style 0.0, use_speaker_boost true, speed 0.96 }`.
- Overrides apply to the expression only: 33 acronyms spoken as letters or words (for example `ICQA` as
  `I-C-Q-A`, `SKU` as `skew`) and a short list of inline IPA traps (`buoy`, `chassis`, `takt time`). Meanings and
  examples are plain sentences.
- If the account rejects `wav_32000`, use `wav_24000`; never an MP3 seed.

## 5. Run book (macOS)

```bash
brew install ffmpeg                                   # once
npm run audio:plan                                    # free: counts, sizes, overrides
export ELEVENLABS_API_KEY=... ELEVENLABS_US_VOICE_ID=...
python3 tools/audio/generate_audio.py generate --sample 30   # listen to audio/seed before paying for more
python3 tools/audio/generate_audio.py generate               # full seed, resumable, 3 workers
python3 tools/audio/generate_audio.py master --archive-flac  # app MP3s + audio-manifest.json
npm run deploy                                        # uploads only clips R2 does not have yet
```

After deploy, the admin Catalog view shows clip coverage per card, and learners' phones replace the device
voice (decision 0006) with the recordings as clips arrive.

## 6. Integration contract

`content/audio/audio-manifest.json` (written by `master`, committed to Git so releases are reproducible):

```json
{ "schema": 1, "accent": "us", "format": "mp3 mono 64 kbps 32 kHz",
  "clips": [ { "id": "en-17d3a823224d656b", "slot": "term", "sha256": "…64 hex…", "bytes": 10656, "text": "circle back" } ] }
```

`npm run build` maps it into `content/audio-index.<sha>.json`, which the release manifest lists as required.
The clips themselves are optional offline objects: two-card lookahead fetches them as you study, and Offline
downloads > Full library fetches the rest. Every clip is verified against its SHA-256 before it is stored.

Changing a meaning or example in the catalog changes its text; the next `generate` re-creates only that clip,
and `master` gives it a new digest, so phones download only that file.
