# Listen recordings: how they reach a release

Listen ([0050](../decisions/0050-listen-on-the-phone.md), [0051](../decisions/0051-listen-plays-one-recording.md))
plays three kinds of recording: the card's English expression and example (the same clips as Study), the meaning
in each Meaning language, and short narration lines in each interface language. They are made by the audio tools
in `tools/audio` ([0046](../decisions/0046-recorded-voice.md)) and published with the release like every other clip.

## The manifest

`content/audio/listen-manifest.json`, beside Study's `audio-manifest.json`:

```json
{
  "schema": 1,
  "voice": "google-…",
  "format": "mp3 mono 64 kbps 24 kHz",
  "clips": [{ "id": "<card id>", "slot": "meaning", "lang": "pt-BR", "sha256": "…", "bytes": 21345, "text": "…" }],
  "prompts": [{ "cue": "intro.focus", "locale": "pt-BR", "sha256": "…", "bytes": 18000, "text": "…" }]
}
```

- `voice` is `google-<name>`, `elevenlabs-<name>` or another lowercase id; it names every Listen index, so a
  second voice can be published beside the first.
- Meanings are only for `pt-BR`, `es` and `fr`; the English meaning is Study's own `meaning` clip. Prompt cues are
  those of `content/audio/listen-prompts.csv`, in `en`, `pt-BR`, `es` or `fr`.
- With partial recordings, the list omits cards without the needed clips. If French audio
  is missing and English is available, the learner can choose English instructions and
  spoken meanings for this visit (0160). The written languages stay the same. See the
  [manifest inventory](audio-pipeline-spec.md#recordings-in-the-repository-manifests).

`npm run content` checks the manifest and writes one optional index per language,
`build/content/listen-<voice>-<locale>.<sha>.json`. The release lists them under `content.listen`; the learner app
shows Listen only when that entry exists.

## Where the files are

| Variable | Default | Holds |
| --- | --- | --- |
| `FLUENT_AUDIO_DIR` | `audio/` | the audio work folder; its `app/` folder has the mastered clips, named `<sha256>.mp3` |
| `FLUENT_AUDIO_MANIFESTS` | `content/audio/` | `audio-manifest.json` and `listen-manifest.json` |

The [release process](../operations/deploy.md#routine-release) checks both manifests.
Staging requires all named files in `app/`, even for objects already stored.
Promotion copies verified staged objects. The local development publisher alone
uses `--allow-missing-clips` automatically. The deploy command offers no such flag.

## Test recordings

`node tools/audio/fixture-recordings.mjs` needs ffmpeg. It writes five short tones and both manifests into
`tests/fixtures/audio`. It includes “cutting-edge” for the large text test and the last eleven other cards
in the fixed catalog of the tests (`tests/fixtures/catalog.csv`, [0512](../decisions/0512-fixed-test-catalog.md)). Narration covers English, Portuguese and Spanish. French is absent, as is the Portuguese
meaning for the first card in ID order. The browser tests and `npm run render:screens` use these recordings
through `npm run dev -- --audio-fixtures`.
