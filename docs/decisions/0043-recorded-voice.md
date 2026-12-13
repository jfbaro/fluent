# 0043 Recorded voice: Google Chirp 3 HD on its free tier

**Status.** Accepted. Amends [0005](0005-audio-scope-and-format.md) (voice, seed and delivery rate) and
[0026](0026-free-tiers-only.md) (a Google Cloud billing account, and recorded audio).

**Context.** Until a clip exists the phone's own voice reads cards ([0006](0006-device-voice-until-recordings-exist.md)).
On 13 December 2026 the owner listened to ElevenLabs voices and liked "Max", but recording every line costs about
US$53 for English and Portuguese and about US$99 for all four languages, and Fluent pays for nothing while it grows
(0026). Google Cloud Text-to-Speech gives 1 million characters of its Chirp 3 HD voices free each month, and its 30
voices speak English, Brazilian Portuguese, Spanish and French under the same names. The owner chose Google for the
first version and wants the same person speaking in every language.

**Decision.**

- **Voice.** Google Cloud Text-to-Speech, Chirp 3 HD, one voice name for all four languages: `en-US`, `pt-BR`,
  `es-US` (Latin American Spanish) and `fr-FR`. The owner picks it by ear from a sample of Charon, Iapetus, Achird and
  Erinome; Charon is the default until then.
- **What is recorded.** For Study, the three US English lines of every card: expression, meaning and example (0005).
  For Listen, every card's meaning in Portuguese, Spanish and French, and Listen's narration in the four languages
  (`content/audio/listen-prompts.csv`). About 992,000 characters in all, about 600,000 for English and Portuguese.
- **One preset per kind of line.** The expression is said alone at 0.9 speed and ends on a full stop, so it ends on
  a falling tone. Meanings, examples and narration are read at normal speed. Acronyms are spelled out (`I-C-Q-A`), and
  a slash between words is read as "or". 25 hard words and acronyms said as words (mezzanine, SKU) and 26
  expressions with a word that has two pronunciations (wind down, get wind of) get IPA hints, which Google takes as
  custom pronunciations. A hint Google refuses is dropped for that line, and the line is listed for listening.
- **Free tier.** Google needs a billing account even for free use; it has a US$1 budget alert. The audio tool counts
  the characters it sends each month (Pacific time, as Google bills) and stops at 950,000, 50,000 under the free
  million. What does not fit waits for the next month, and the same command carries on.
- **Quality.** Before the full run, the owner listens to a sample page. After it, every clip is transcribed back with
  Whisper on the Mac (free, offline) and compared with its text, and measured for silence, clipping and pace. A clip
  that fails is recorded again, slightly slower or faster, up to three takes. Doubtful clips are listed on a page for
  listening. Mastering leaves out clips that failed.
- **Formats.** The seed is 16-bit WAV at the voice's own rate (24 kHz for Chirp 3 HD). The app's MP3s stay as in
  0005 (mono, 64 kbps, two-pass loudness to -16 LUFS, named by their SHA-256), at the seed's rate, with silence
  trimmed at both ends.
- **Key.** A Google API key restricted to Text-to-Speech, kept on the owner's Mac in
  `~/.config/fluent/google-tts-key` (or `GOOGLE_TTS_API_KEY`). Never in the repository, a command line or chat.
- **Later.** ElevenLabs "Max" (voice `Gfpl8Yo74Is0W6cPUWWT`, model Multilingual v2, its presets kept in the tool)
  is the choice for recording everything again if Fluent succeeds and can pay. That model takes no language code and
  no phonetic hints, so the tool sends respellings instead. Clips made earlier by hand with ElevenLabs are not used.

**Consequences.** The recordings cost nothing while they stay under the cap. All four languages need two months:
English and Portuguese first, Spanish and French after. A new voice means recording everything again, but file
names stay the same, so the app needs no change. A Google voice is less expressive than Max; the owner judged one
voice across the four languages more important.
