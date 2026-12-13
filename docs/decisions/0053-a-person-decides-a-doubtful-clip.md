# 0053 A person who listens decides a doubtful clip

**Status.** Accepted. Amends [0046](0046-recorded-voice.md) (quality: what happens after a person listens).

**Context.** The December 2026 run recorded 13,808 clips in English, Portuguese and Spanish. Whisper cleared all but
826: 817 were probably fine and are kept, and 9 failed three takes and were left out. Six of those nine look right from
the text: Whisper wrote a word the way it sounds ("chute" as "shoot") or split one ("mal sucedida"). The owner can
listen to them on the review page, but until now nothing heard there could change a clip's fate. Three takes is the
limit, so no command could bring a clip back once a person said it was fine, and none could take back a clip a person
heard as wrong.

**Decision.**

- **The ear has the last word.** After listening, `generate_audio.py verdict --ok CLIP...` marks clips that sound
  right and `--redo CLIP...` clips that sound wrong. A right clip passes: `master` keeps it, even after three failed
  takes. A wrong clip fails: `generate --retake` records it again, and `master` leaves it out until a new take
  passes.
- **For the take that was heard.** A verdict is kept with the digest of the take it was given on, in
  `audio/seed/<voice>/verdicts.json`. A new take, because of a retake or because its words changed, is checked
  afresh, and a person listens again if the check doubts it.
- **Other words when the voice keeps getting it wrong.** A clip that sounds wrong on its last take needs different
  words or a pronunciation hint in `tools/audio/spoken_lines.py`. A line whose words or hints change starts again
  from its first take. The first such change: Portuguese lines say "EUA" in full, as "Estados Unidos", because
  Whisper heard "eu há" in all three takes.

**Consequences.** The 6 clips that look right can reach the app with no new recording, and any clip the owner hears
as wrong leaves it, all for free (a verdict sends nothing to Google). The check stays the first filter, so a person
listens to a few dozen clips, not thousands. A verdict is a person's judgement and is not checked again unless the
take changes.
