# Recorded Audio Specification

**Recording plan** v3, 13 December 2026. Replaces v2 (ElevenLabs `eleven_v4`, English only)
**Catalog:** `content/catalog/catalog.csv` (3,189 cards after [0450](../decisions/0450-advanced-executive-expressions.md)) · **Narration:** `content/audio/listen-prompts.csv`
**Voice:** Google Cloud Text-to-Speech, Chirp 3 HD, one voice name in four languages ([0046](../decisions/0046-recorded-voice.md))
**Tool:** `tools/audio/` (Python 3.9+ standard library; `ffmpeg` to master; Whisper to check)

## Recordings in the repository manifests

On 21 December 2026 both indexes name `google-charon`, mono MP3 at 64 kbps and 24 kHz.
The 16,146 references have distinct digests and cover 543,457,728 bytes. All card IDs in the
manifests belong to the current catalog. Check each site's release and storage separately.

| Language | Expressions | Meanings | Examples | Listen prompts |
| --- | ---: | ---: | ---: | ---: |
| English | 3,189 | 3,189 | 3,189 | 71 |
| Brazilian Portuguese | 0 | 3,181 | 0 | 71 |
| Spanish | 0 | 3,185 | 0 | 71 |
| French | 0 | 0 | 0 | 0 |

English covers every Study card. Listen reuses those clips. Eight Portuguese
and four Spanish meanings lack recordings. French has written content and the option to
[listen in English for one visit](../decisions/0160-english-audio-for-a-visit.md).
The plan below counts intended lines, including those still to record.

## 1. What changed from v2

| Topic | v2 | v3 |
| --- | --- | --- |
| Voice | ElevenLabs `eleven_v4`, paid | Google Chirp 3 HD on its free tier; ElevenLabs "Max" kept for a later paid re-recording |
| Lines | Study's three English lines per card | Also every card's meaning in Portuguese, Spanish and French, and Listen's narration in four languages |
| Pronunciation | Inline IPA inside the text | IPA hints sent beside the text (Google custom pronunciations); respellings for voices without hints |
| Cost control | Plan credits | The tool counts characters per month and stops 50,000 under the free million |
| Quality | Listen to a 30-clip sample | Eight voices sampled, measured and side by side; every clip transcribed back with Whisper and measured; retakes |
| Seed | `wav_32000` | 16-bit WAV at the voice's own rate: 24 kHz (Google), 32 kHz (ElevenLabs) |
| App MP3 | 32 kHz, leading silence trimmed | The seed's rate, silence trimmed at both ends; clips that failed the check are left out |
| Commands | `plan`, `generate`, `master` | `plan`, `sample`, `compare`, `generate` (with `--dry-run`, `--retake`), `check`, `master` |
| Voices | One | Each voice in its own folder, named in both manifests, so a second voice can be offered later |

## 2. What is recorded

`npm run audio:plan` on 21 December 2026 counts all 3,189 cards and 71 prompts per language.
The character total includes lines already recorded.

| Language | Kind | Lines | Characters | File name |
| --- | --- | ---: | ---: | --- |
| en | narration | 71 | 3,106 | `listen-{cue}-en.wav` |
| en | expression | 3,189 | 49,509 | `{id}-term-us.wav` |
| en | meaning | 3,189 | 274,406 | `{id}-meaning-us.wav` |
| en | example | 3,189 | 209,450 | `{id}-example-us.wav` |
| pt-BR | narration, meaning | 71 + 3,189 | 204,231 | `listen-{cue}-pt-BR.wav`, `{id}-meaning-pt-BR.wav` |
| es | narration, meaning | 71 + 3,189 | 233,501 | `listen-{cue}-es.wav`, `{id}-meaning-es.wav` |
| fr | narration, meaning | 71 + 3,189 | 242,997 | `listen-{cue}-fr.wav`, `{id}-meaning-fr.wav` |
| **All** | | **19,418** | **1,217,200** | |

December's free tier held the first run (821,000 characters, catalog v8.1.0) and 96,000 characters of catalog v10. One
paid run on 14 December completed English (79,000 characters, decision
[0092](../decisions/0092-one-paid-run-for-english.md)). The remaining 363,000 characters, including French, were planned for January 2027. Study's names are unchanged, so Study's clips
keep working whatever voice made them.

Lines are recorded in the order a learner meets them: the narration first, then card by card (editorial priority,
then catalog order), so a run that stops part way leaves whole cards. Clips whose words the catalog has changed since
come before all of them (decision [0086](../decisions/0086-a-clip-says-what-its-card-says.md)).

## 3. How each kind of line is read

All wording is decided in `tools/audio/spoken_lines.py`, so every voice reads exactly the same text.

| Kind | Text | Google preset |
| --- | --- | --- |
| Expression | `audio_text_us`, ending on a full stop; acronyms spelled out (`ICQA` as `I-C-Q-A`) | speed 0.9 |
| Meaning | The catalog's meaning in that language | speed 1.0 |
| Example | The catalog's English example | speed 1.0 |
| Narration | `spoken_text` of `listen-prompts.csv` | speed 1.0 |

- A slash between words is read as the language's "or"; `PR/FAQ` and `lockout/tagout` are names, read with a pause.
- An abbreviation a voice reads as some other word is said in full: "EUA" in Portuguese is "Estados Unidos"
  (Whisper heard it as "eu há"). Spanish voices already say "EE. UU." as "Estados Unidos". In English, "4PL", "ARR" and
  "TTM" are read letter by letter, and "$10M" as "10 million dollars".
- **Hints.** 68 words, acronyms said as words and Latin or French phrases (`mezzanine`, `SKU` as "skew", `prima facie`)
  carry IPA wherever they appear in an English line. 26 expressions with a heteronym carry the reading that fits them
  on the expression only (`wind down` with /waɪnd/, `get wind of` with /wɪnd/, `go down like a lead balloon` with /lɛd/). The IPA uses only
  the en-US symbols Google lists; a test checks it. Portuguese lines have one hint, "4PL" spelled out ("quatro pê
  éle"), which the owner chose by ear (R499). If Google refuses a hint, the line is recorded without it and
  listed for listening.
- Voices: `en-US`, `pt-BR`, `es-US` and `fr-FR`, each `{locale}-Chirp3-HD-{name}`, LINEAR16 at 24 kHz.
- ElevenLabs (later): voice Max, `eleven_multilingual_v2`, a fixed seed per file and take, presets per kind (stability
  0.7, 0.55 or 0.45; style 0, 0.1 or 0.2; speed 0.9 for the expression). It takes no language code and no hints, so
  hinted words with a respelling ("booey", "skew") are respelled.

## 4. Free tier and cost

The December 2026 plan assumed a monthly allowance of 1,000,000 characters,
US$30 per million beyond it and a US$1 budget alert. Check the provider account
before a run. The tool enforces its own local limit independently of billing.

The tool keeps `audio/characters.json`: characters sent per provider and month, by every command on that Mac
(Pacific time, as Google bills). Before each request it checks the monthly cap, by default 950,000; at the cap it
stops cleanly and the same command carries on next month. `--monthly-cap N` changes the cap; `0` removes it. A
dry run (`generate --dry-run`) shows the table, the characters left this month, and checks that the key works and
the voice exists in every language. It records nothing.

## 5. Quality

1. **Sample.** `sample` records 8 cards (four hard ones: hinted words, a heteronym, a spelled acronym; four
   ordinary ones) and 5 narration lines per language, with each candidate voice, into `audio/samples/<voice>/`, and
   writes `audio/samples/index.html` with the voices side by side. `compare` then measures each voice on the same
   lines: the share of words Whisper gets wrong in each language, how alike the expressions sound, the median
   pitch, how much the pitch moves (standard deviation in semitones), how statements end (the last fifth of voiced
   speech against the median: below zero falls) and the pace. It writes `audio/samples/compare.json` and puts the
   table on top of the sample page. The voice is chosen from these numbers (decision 0046): Charon.
2. **Check.** `check` measures every clip: length, silence before, after and inside the speech, clipping (listed when
   4 samples in a row, or 100 in all, sit at full scale; a peak that touches it now and then is not heard), peak
   level and pace against the median for its kind and language. It then transcribes the clip with Whisper (mlx-whisper
   `whisper-large-v3-turbo` on Apple silicon, faster-whisper `small` elsewhere) and compares it with the text: word
   error rate for sentences (pass up to 12%, fail above 30%), letter similarity for expressions (pass from 80%, fail
   under 55%). Both sides are written one way first: numbers up to 99 as digits (Whisper writes "5" for "cinco",
   "29" for "veintinueve" and "21" for "vingt et un"),
   "U.S." as "US", "EE. UU." as "Estados Unidos", "chute" as "shoot", and "à" as "a" in Portuguese and French. A transcript is kept
   for the same take when the same model made it or when the clip passed, so a quick first pass with a small model
   (`--model mlx-community/whisper-small-mlx`, about a fifth of the time) leaves only the clips in doubt to the
   large one. Results go to `audio/seed/<voice>/check.json`.
3. **Retakes.** `generate --retake` records the failed clips again at 0.95, then 1.05 times the preset's speed (and
   a new seed with ElevenLabs), three takes at most. Then `check` again. A line whose words or hints change (in the
   catalog or in `spoken_lines.py`) is recorded again from its first take.
4. **Listening.** `audio/seed/<voice>/review.html` lists every clip still marked fail or review, worst first, with
   its text, what Whisper heard, why it was flagged and a player.
5. **A person's verdict** (decision 0053). `verdict --ok CLIP...` keeps what sounds right (it passes, so `master`
   keeps it, even after three failed takes); `verdict --redo CLIP...` takes back what sounds wrong (it fails, so
   `--retake` records it again and `master` leaves it out). The verdict holds for the take that was heard, kept in
   `audio/seed/<voice>/verdicts.json`; a new take is checked afresh. A clip that sounds wrong on its last take needs
   other words or a pronunciation hint.

## 6. Two-stage mastering

1. **Seed (lossless).** `generate` saves 16-bit WAV per line in `audio/seed/<voice>/` (for example
   `audio/seed/google-Charon/`). Its `seed_manifest.json` keeps a SHA-256 of everything that shapes a take (voice,
   preset, text, hints, take), so a re-run records only new or changed lines. Each voice has its own folder, so a
   second voice never overwrites the first. `npm run audio:archive` keeps it outside the Mac (section 9). Never re-encode
   from MP3.
2. **App delivery.** `master` transcodes each clip once from the seed: silence trimmed at both ends at -55 dB,
   two-pass loudness normalisation to -16 LUFS with -1.5 dBTP, a 60 ms tail so the last consonant is never clipped
   on iOS, mono MP3 at a constant 64 kbps at the seed's rate (so Listen can tell a clip's length from its size).
   Each file is named by the SHA-256 of its bytes in `audio/app/`. Study's English clips go to
   `content/audio/audio-manifest.json`; Listen's meanings in Portuguese, Spanish and French and its narration go to
   `content/audio/listen-manifest.json`. Listen reuses Study's English recordings. Leave out failed takes, lines
   that changed and cards that left the catalog. Their recordings stay in the seed (0086). Every catalog front
   needs a recording before publication (0092). Study can read an unrecorded line with an installed US English
   voice ([0457](../decisions/0457-local-pronunciation.md)). Listen always requires recordings.
   `--archive-flac` also writes FLAC copies to `audio/seed-flac/<voice>/`, again for a clip recorded again.

`audio/` is git-ignored: the recordings are server data, never part of the repository (decision 0146). Published
clips live in R2; the seed lives on the Mac and, as an archive, in Google Drive.

## 7. Run book (owner's Mac)

```bash
brew install ffmpeg                                        # once
python3 -m venv ~/.venvs/fluent-audio && ~/.venvs/fluent-audio/bin/pip install mlx-whisper   # once, for check
# The key: an API key restricted to Cloud Text-to-Speech, in ~/.config/fluent/google-tts-key (mode 600)
export FLUENT_AUDIO_DIR="$HOME/Documents/Fluent-app/audio"   # where npm run deploy looks for audio/app
npm run audio:plan                                         # free: counts and the characters left this month
python3 tools/audio/generate_audio.py sample               # the candidate voices
~/.venvs/fluent-audio/bin/python tools/audio/generate_audio.py compare   # numbers per voice; open the sample page
python3 tools/audio/generate_audio.py generate --languages en,pt-BR,es --dry-run
python3 tools/audio/generate_audio.py generate --languages en,pt-BR,es
~/.venvs/fluent-audio/bin/python tools/audio/generate_audio.py check --languages en,pt-BR,es --model mlx-community/whisper-small-mlx
~/.venvs/fluent-audio/bin/python tools/audio/generate_audio.py check --languages en,pt-BR,es   # large model: only clips in doubt
python3 tools/audio/generate_audio.py generate --languages en,pt-BR,es --retake   # then check again
python3 tools/audio/generate_audio.py verdict --ok NAME.wav --redo OTHER.wav   # after listening to review.html
python3 tools/audio/generate_audio.py master --archive-flac
npm run audio:archive                                      # then upload the file it names to Google Drive (section 9)
```

`--voice NAME` selects a different voice (0046). Include `fr` in `--languages` to
prepare French. Recheck the verdicts and rerun `master` before archiving. Commit
the manifests with the matching catalog through a pull request. Follow the
[release procedure](../operations/deploy.md#routine-release) from clean main after
Full passes. Staging needs the files. Production promotion copies staged bytes.
Admin Catalog reports coverage for the release it reads.

## 8. Integration contract

`content/audio/audio-manifest.json` (written by `master`, committed to Git so releases are reproducible):

```json
{ "schema": 1, "voice": "google-charon", "accent": "us", "format": "mp3 mono 64 kbps 24 kHz",
  "clips": [ { "id": "en-17d3a823224d656b", "slot": "term", "sha256": "…64 hex…", "bytes": 10656, "text": "circle back." } ] }
```

`content/audio/listen-manifest.json` (written by `master` beside it, same voice and format):

```json
{ "schema": 1, "voice": "google-charon", "format": "mp3 mono 64 kbps 24 kHz",
  "clips": [ { "id": "en-17d3a823224d656b", "slot": "meaning", "lang": "pt-BR", "sha256": "…", "bytes": 31200, "text": "…" } ],
  "prompts": [ { "cue": "intro.hello", "locale": "en", "sha256": "…", "bytes": 12288, "text": "Welcome to Fluent." } ] }
```

A line can be absent from a manifest after a failed check or before recording.
A missing file named by a manifest stops a staging publish. The required
`/content/audio-index.<digest>.json` maps Study slots to optional recordings.
A slot without a reference can use device speech. A failed fetch for an indexed
clip does not switch to speech. Listen only plays verified recordings.

The [offline specification](../architecture/cache-offline-release-spec.md#93-study-lookahead)
describes the short Study queue and the 200-card forecast. Full library covers
required files and Study recordings. Separate optional Listen indexes, additional
meanings and prompts download as needed. The service worker checks SHA-256 before
keeping a complete recording. Publishing also stores Study's recordings in library
packs, which Full library fetches and splits back into separate recordings
([0351](../decisions/0351-library-packs.md)).

Changing a meaning or example in the catalog changes its text; the next `generate` re-creates only that clip,
and `master` gives it a new digest, so phones download only that file.

## 9. Keeping the recordings (decision 0146)

The recordings are the server's data, like the database: not part of the open-source app, so never in Git. A guard
(`tools/quality/no-recordings.test.mjs`, in `npm test`, so in the pre-push hook and CI) fails if Git tracks a sound file
other than the welcome card's clip (`apps/learner/src/assets/welcome.mp3`, bundled so the first card speaks offline)
and the synthetic test tones in `tests/fixtures/audio/app/`.

Where they live:

| Copy | What it holds | Who reads it |
| --- | --- | --- |
| `audio/` on the owner's Mac (`FLUENT_AUDIO_DIR`) | everything: seed WAV, FLAC copies, checks, verdicts, app MP3s | the tools and `npm run deploy` |
| Google Drive, folder "Fluent recordings" | the archive below, the two newest | the owner, to restore |
| R2, production and staging buckets | the app MP3s of each release | the Worker after a session or a [five-minute pass](../decisions/0239-clip-pass.md) check |

After every recording session (after `master`):

```bash
npm run audio:archive    # writes audio/archive/fluent-recordings-<date>.tar and prints its size
```

Upload that file to the "Fluent recordings" folder in Google Drive (drag it into drive.google.com, or into the Google
Drive folder in Finder), and keep the two newest there. The archive holds the seed as FLAC (lossless, about half the
size of the WAV), every `seed_manifest.json`, `check.json` and `verdicts.json`, `characters.json`, and the app MP3s
the manifests in Git name, with a `SHA256SUMS` of all of them. The listening pages and samples are left out: the tools
write them again.

To restore on a new Mac (after `npm ci` and `brew install ffmpeg`), download the newest archive and run:

```bash
npm run audio:restore -- ~/Downloads/fluent-recordings-<date>.tar   # into FLUENT_AUDIO_DIR, or --into <folder>
```

It checks every file against `SHA256SUMS`, never overwrites a file that differs (it stops and names the first one),
and decodes the seed back to WAV. Check the restored collection against the current manifests
before preparing another release.
