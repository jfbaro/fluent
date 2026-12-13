# Recorded Audio Specification

**Version:** 3.0 · **Date:** 2026-12-13 · **Replaces:** version 2.0 (ElevenLabs `eleven_v4`, English only)
**Catalog:** `content/catalog/candidates-v8.1.0.csv` (2,551 cards) · **Narration:** `content/audio/listen-prompts.csv`
**Voice:** Google Cloud Text-to-Speech, Chirp 3 HD, one voice name in four languages ([0042](../decisions/0042-recorded-voice.md))
**Tool:** `tools/audio/` (Python 3.9+ standard library; `ffmpeg` to master; Whisper to check)

## 1. What changed from v2

| Topic | v2 | v3 |
| --- | --- | --- |
| Voice | ElevenLabs `eleven_v4`, paid | Google Chirp 3 HD on its free tier; ElevenLabs "Max" kept for a later paid re-recording |
| Lines | Study's three English lines per card | Also every card's meaning in Portuguese, Spanish and French, and Listen's narration in four languages |
| Pronunciation | Inline IPA inside the text | IPA hints sent beside the text (Google custom pronunciations); respellings for voices without hints |
| Cost control | Plan credits | The tool counts characters per month and stops 50,000 under the free million |
| Quality | Listen to a 30-clip sample | Sample page with four voices side by side; every clip transcribed back with Whisper and measured; retakes |
| Seed | `wav_32000` | 16-bit WAV at the voice's own rate: 24 kHz (Google), 32 kHz (ElevenLabs) |
| App MP3 | 32 kHz, leading silence trimmed | The seed's rate, silence trimmed at both ends; clips that failed the check are left out |
| Commands | `plan`, `generate`, `master` | `plan`, `sample`, `generate` (with `--dry-run`, `--retake`), `check`, `master` |

## 2. What is recorded

`npm run audio:plan` on 13 December 2026:

| Language | Kind | Lines | Characters | File name |
| --- | --- | ---: | ---: | --- |
| en | narration | 71 | 3,106 | `listen-{cue}-en.wav` |
| en | expression | 2,551 | 40,216 | `{id}-term-us.wav` |
| en | meaning | 2,551 | 228,895 | `{id}-meaning-us.wav` |
| en | example | 2,551 | 161,847 | `{id}-example-us.wav` |
| pt-BR | narration, meaning | 71 + 2,551 | 165,515 | `listen-{cue}-pt-BR.wav`, `{id}-meaning-pt-BR.wav` |
| es | narration, meaning | 71 + 2,551 | 191,687 | `listen-{cue}-es.wav`, `{id}-meaning-es.wav` |
| fr | narration, meaning | 71 + 2,551 | 201,172 | `listen-{cue}-fr.wav`, `{id}-meaning-fr.wav` |
| **All** | | **15,590** | **992,438** | |

English and Portuguese are about 600,000 characters, so they fit one month of the free tier. Spanish and French
follow the next month. Study's names are unchanged, so Study's clips keep working whatever voice made them.

Lines are recorded in the order a learner meets them: the narration first, then card by card (editorial priority,
then catalog order). A run that stops part way leaves whole cards.

## 3. How each kind of line is read

All wording is decided in `tools/audio/spoken_lines.py`, so every voice reads exactly the same text.

| Kind | Text | Google preset |
| --- | --- | --- |
| Expression | `audio_text_us`, ending on a full stop; acronyms spelled out (`ICQA` as `I-C-Q-A`) | speed 0.9 |
| Meaning | The catalog's meaning in that language | speed 1.0 |
| Example | The catalog's English example | speed 1.0 |
| Narration | `spoken_text` of `listen-prompts.csv` | speed 1.0 |

- A slash between words is read as the language's "or"; `PR/FAQ` and `lockout/tagout` are names, read with a pause.
- **Hints.** 25 words and acronyms said as words (`mezzanine`, `chassis`, `SKU` as "skew") carry IPA wherever they
  appear in an English line. 26 expressions with a heteronym carry the reading that fits them on the expression only
  (`wind down` with /waɪnd/, `get wind of` with /wɪnd/, `go down like a lead balloon` with /lɛd/). The IPA uses only
  the en-US symbols Google lists; a test checks it. If Google refuses a hint, the line is recorded without it and
  listed for listening.
- Voices: `en-US`, `pt-BR`, `es-US` and `fr-FR`, each `{locale}-Chirp3-HD-{name}`, LINEAR16 at 24 kHz.
- ElevenLabs (later): voice Max, `eleven_multilingual_v2`, a fixed seed per file and take, presets per kind (stability
  0.7, 0.55 or 0.45; style 0, 0.1 or 0.2; speed 0.9 for the expression). It takes no language code and no hints, so
  hinted words with a respelling ("booey", "skew") are respelled.

## 4. Free tier and cost

Google gives 1,000,000 Chirp 3 HD characters free each month and charges US$30 per million beyond. It needs a
billing account even for free use; the account has a US$1 budget alert.

The tool keeps `audio/characters.json`: characters sent per provider and month, by every command on that Mac
(Pacific time, as Google bills). Before each request it checks the monthly cap, by default 950,000; at the cap it
stops cleanly and the same command carries on next month. `--monthly-cap N` changes the cap; `0` removes it. A
dry run (`generate --dry-run`) shows the table, the characters left this month, and checks that the key works and
the voice exists in every language. It records nothing.

## 5. Quality

1. **Sample.** `sample` records 5 cards (three hard ones: a hinted word, a heteronym, a spelled acronym; two
   ordinary ones) and 5 narration lines per language, with four voices, into `audio/samples/`, and writes
   `audio/samples/index.html` with the voices side by side. The full run starts only after the owner picks a voice.
2. **Check.** `check` measures every clip: length, silence before, after and inside the speech, clipping, peak level
   and pace against the median for its kind and language. It then transcribes the clip with Whisper (mlx-whisper
   `whisper-large-v3-turbo` on Apple silicon, faster-whisper `small` elsewhere) and compares it with the text: word
   error rate for sentences (pass up to 12%, fail above 30%), letter similarity for expressions (pass from 80%, fail
   under 55%). Results go to `audio/seed/check.json`.
3. **Retakes.** `generate --retake` records the failed clips again at 0.95, then 1.05 times the preset's speed (and
   a new seed with ElevenLabs), three takes at most. Then `check` again.
4. **Listening.** `audio/review.html` lists every clip still marked fail or review, worst first, with its text, what
   Whisper heard, why it was flagged and a player.

## 6. Two-stage mastering

1. **Seed (lossless).** `generate` saves 16-bit WAV per line in `audio/seed/`. `audio/seed/seed_manifest.json` keeps
   a SHA-256 of everything that shapes a take (voice, preset, text, hints, take), so a re-run records only new or
   changed lines. Archive the seed (or its FLAC copy) in Google Drive. Never re-encode from MP3.
2. **App delivery.** `master` transcodes Study's English clips once from the seed: silence trimmed at both ends at
   -55 dB, two-pass loudness normalisation to -16 LUFS with -1.5 dBTP, a 60 ms tail so the last consonant is never
   clipped on iOS, mono MP3 at 64 kbps at the seed's rate. Each file is named by the SHA-256 of its bytes in
   `audio/app/`. Clips that failed the check are left out, so the device voice reads them until a retake passes.
   `--archive-flac` also writes FLAC copies to `audio/seed-flac/`. Listen's clips stay in the seed until the Listen
   release reads them.

`audio/` is git-ignored. Published clips live in R2; the seed lives in Google Drive.

## 7. Run book (owner's Mac)

```bash
brew install ffmpeg                                        # once
python3 -m venv ~/.venvs/fluent-audio && ~/.venvs/fluent-audio/bin/pip install mlx-whisper   # once, for check
# The key: an API key restricted to Cloud Text-to-Speech, in ~/.config/fluent/google-tts-key (mode 600)
npm run audio:plan                                         # free: counts and the characters left this month
python3 tools/audio/generate_audio.py sample               # then open audio/samples/index.html and pick a voice
python3 tools/audio/generate_audio.py generate --languages en,pt-BR --voice NAME --dry-run
python3 tools/audio/generate_audio.py generate --languages en,pt-BR --voice NAME
~/.venvs/fluent-audio/bin/python tools/audio/generate_audio.py check --languages en,pt-BR
python3 tools/audio/generate_audio.py generate --languages en,pt-BR --voice NAME --retake   # then check again
python3 tools/audio/generate_audio.py master --archive-flac
npm run deploy                                             # uploads only clips R2 does not have yet
```

Next month: the same commands with `--languages es,fr`.

After deploy, the admin Catalog view shows clip coverage per card, and learners' phones replace the device voice
(decision 0006) with the recordings as clips arrive.

## 8. Integration contract

`content/audio/audio-manifest.json` (written by `master`, committed to Git so releases are reproducible):

```json
{ "schema": 1, "accent": "us", "format": "mp3 mono 64 kbps 24 kHz",
  "clips": [ { "id": "en-17d3a823224d656b", "slot": "term", "sha256": "…64 hex…", "bytes": 10656, "text": "circle back." } ] }
```

`npm run build` maps it into `content/audio-index.<sha>.json`, which the release manifest lists as required.
The clips themselves are optional offline objects: two-card lookahead fetches them as you study, and Offline
downloads > Full library fetches the rest. Every clip is verified against its SHA-256 before it is stored.

Changing a meaning or example in the catalog changes its text; the next `generate` re-creates only that clip,
and `master` gives it a new digest, so phones download only that file.
