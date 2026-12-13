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
- A language may be missing, wholly or for some cards. Listen then names the language or leaves those cards out.

`npm run content` checks the manifest and writes one optional index per language,
`build/content/listen-<voice>-<locale>.<sha>.json`. The release lists them under `content.listen`; the learner app
shows Listen only when that entry exists.

## Where the files are

| Variable | Default | Holds |
| --- | --- | --- |
| `FLUENT_AUDIO_DIR` | `audio/` | the audio work folder; its `app/` folder has the mastered clips, named `<sha256>.mp3` |
| `FLUENT_AUDIO_MANIFESTS` | `content/audio/` | `audio-manifest.json` and `listen-manifest.json` |

`npm run deploy` publishes every clip both manifests name. A clip named in a manifest but missing from `app/` stops
the publish, unless `--allow-missing-clips` is given (the local Worker always allows it).

## Test recordings

`node tools/audio/fixture-recordings.mjs` (needs ffmpeg) writes five short tones in the production format and both
manifests for the last twelve catalog cards into `tests/fixtures/audio`: narration in English, Portuguese and
Spanish, none in French, and no Portuguese meaning for the first of those cards in ID order. `npm run dev --
--audio-fixtures` publishes them; the browser tests and `npm run render:screens` use them.
