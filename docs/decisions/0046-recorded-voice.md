# 0046 Recorded voice: Google Chirp 3 HD on its free tier

**Status.** Accepted, amended by [0053](0053-a-person-decides-a-doubtful-clip.md) and
[0085](0085-a-clip-says-what-its-card-says.md). Amends
[0005](0005-audio-scope-and-format.md) (voice, seed and delivery rate) and [0026](0026-free-tiers-only.md) (a Google
Cloud billing account, and recorded audio).

**Context.** Until a clip exists the phone's own voice reads cards ([0006](0006-device-voice-until-recordings-exist.md)).
On 13 December 2026 the owner listened to ElevenLabs voices and liked "Max", but recording every line costs about
US$53 for English and Portuguese and about US$99 for all four languages, and Fluent pays for nothing while it grows
(0026). Google Cloud Text-to-Speech gives 1 million characters of its Chirp 3 HD voices free each month, and its 30
voices speak English, Brazilian Portuguese, Spanish and French under the same names. The owner chose Google for the
first version and wants the same person speaking in every language. His brief for the voice: a confident executive,
not an arrogant one, because most learners are directors and above; male for now, and later perhaps a similar female
voice that each learner can choose.

**Decision.**

- **Voice.** Google Cloud Text-to-Speech, Chirp 3 HD, one voice name for all four languages: `en-US`, `pt-BR`,
  `es-US` (Latin American Spanish) and `fr-FR`. Eight male voices are sampled, the ones Google describes as
  informative, firm, knowledgeable, clear, even or smooth: Charon, Rasalgethi, Orus, Alnilam, Sadaltager, Iapetus,
  Schedar and Algieba. The owner asked for the full run without waiting to listen, so the tool measures each voice on
  the same lines (`compare`) and the choice follows these measures, in this order: Whisper understands it in all four
  languages (fewest words wrong); a low to middle pitch; pitch that moves enough to sound engaged but not excited;
  statements that end falling, as settled statements do; a moderate pace. Every sample is kept, so the owner can
  listen and change the voice later.
- **Chosen: Charon** (`google-charon`). On the same 68 lines per voice (544 clips, measured on 13 December 2026),
  Charon, Orus and Sadaltager had the fewest words wrong (2.4%, 2.2% and 2.2%; the other five 2.6% to 3.2%), and
  nothing flagged beyond the lines every voice shared. Of those three, Charon has the lowest pitch in English (107 Hz;
  Orus 130, Sadaltager 124), statements that end lower (-1.5 semitones; -1.4 and -1.1), pitch that moves 4.3
  semitones (3.2 and 3.8) and a moderate pace (17.3 characters a second; 18.0 and 17.4). It sounds higher in
  Portuguese and Spanish (131 and 133 Hz).
- **What is recorded.** For Study, the three US English lines of every card: expression, meaning and example (0005).
  For Listen, every card's meaning in Portuguese, Spanish and French, and Listen's narration in the four languages
  (`content/audio/listen-prompts.csv`). With 2,718 cards: about 1,028,000 characters in all, 454,000 for English,
  170,000 for Portuguese, 197,000 for Spanish and 206,000 for French.
- **One voice id everywhere.** Each voice keeps its own recordings (`audio/seed/google-<name>/`), and both manifests
  name the voice they hold (`"voice": "google-<name>"`): `content/audio/audio-manifest.json` for Study and
  `content/audio/listen-manifest.json` for Listen. A second voice, such as a similar female one, can then be recorded
  beside the first and offered as a learner's choice, with only the chosen voice downloaded to the phone. That choice
  is not built yet.
- **One preset per kind of line.** The expression is said alone at 0.9 speed and ends on a full stop, so it ends on
  a falling tone. Meanings, examples and narration are read at normal speed. Acronyms are spelled out (`I-C-Q-A`), and
  a slash between words is read as "or". 25 hard words and acronyms said as words (mezzanine, SKU) and 26
  expressions with a word that has two pronunciations (wind down, get wind of) get IPA hints, which Google takes as
  custom pronunciations. A hint Google refuses is dropped for that line, and the line is listed for listening.
- **Free tier.** Google needs a billing account even for free use; it has a US$1 budget alert. The audio tool counts
  the characters it sends each month (Pacific time, as Google bills) and stops at 950,000, 50,000 under the free
  million. What does not fit waits for the next month, and the same command carries on: English, Portuguese and
  Spanish in December 2026, French from 1 January 2027. Listen works without the French clips until then.
- **Quality.** Before the full run, the sample of each voice is measured, and the page puts the voices side by side
  for listening. After it, every clip is transcribed back with Whisper on the Mac (free, offline) and compared with
  its text, and measured for silence, clipping and pace. A number said in words and written by Whisper in digits, and
  two spellings that sound the same ("à" and "a"), count as the same word. A clip that fails is recorded again,
  slightly slower or faster, up to three takes. Doubtful clips are listed on a page for
  listening. Mastering leaves out clips that failed.
- **Formats.** The seed is 16-bit WAV at the voice's own rate (24 kHz for Chirp 3 HD). The app's MP3s stay as in
  0005 (mono, constant 64 kbps, two-pass loudness to -16 LUFS, named by their SHA-256), at the seed's rate, with
  silence trimmed at both ends. Listen reuses Study's English clips, so no English line is stored twice.
- **Key.** A Google API key restricted to Text-to-Speech, kept on the owner's Mac in
  `~/.config/fluent/google-tts-key` (or `GOOGLE_TTS_API_KEY`). Never in the repository, a command line or chat.
- **Later.** ElevenLabs "Max" (voice `Gfpl8Yo74Is0W6cPUWWT`, model Multilingual v2, its presets kept in the tool)
  is the choice for recording everything again if Fluent succeeds and can pay. That model takes no language code and
  no phonetic hints, so the tool sends respellings instead. Clips made earlier by hand with ElevenLabs are not used.

**Consequences.** The recordings cost nothing while they stay under the cap. All four languages need two months.
A new voice means recording everything again into its own folder; the app reads the voice from the manifests. A
Google voice is less expressive than Max; the owner judged one voice across the four languages more important. The
voice is chosen by measures rather than by ear, which the samples let the owner overturn at any time.
