# 0092 One paid run completes the English recordings, and the front of a card is never the phone's voice

**Status.** Accepted. Recorded on 14 December 2026. An exception to [0026](0026-free-tiers-only.md) (nothing is paid
for), for one run. Amends [0086](0086-a-clip-says-what-its-card-says.md) (what January records),
[0079](0079-a-welcome-your-way-and-a-guided-first-card.md) (the voice of the welcome card) and
[0006](0006-device-voice-until-recordings-exist.md) (the expression of a catalog card always has a recording).

**Context.** After the free run of 13 December, 420 of the 3,232 cards still had an English line read by the phone's own
voice until January. The owner asked what the missing English would cost and, with an estimate of US$2 to US$3, chose
to pay for it now. The English on the front matters most to the owner: a robotic voice there puts a learner off at
first sight. The very first card anyone hears, on the welcome screen, was still read by the phone's voice, because the
catalog's recordings are served only to someone signed in.

**Decision.**

- **English only, once.** The tool's brake was lifted for this run alone, with `--monthly-cap 1030000` on the command.
  The default stays 950,000, so any other run stops inside the free tier as before.
- **A limit on the bill.** The cap let at most 30,000 characters past Google's free million, US$0.90.
- **Portuguese, Spanish and French meanings** and the French narration wait for January's free tier.
- **Every front has a recording.** A unit test fails while any catalog card has no recording of its expression, so a new
  card is recorded before it is published. Expressions a learner adds are still read by the phone's voice: there is no
  recording of them.
- **The welcome card ships its own.** `apps/learner/src/assets/welcome.mp3` is the published recording of its
  expression, in the same voice, public like the rest of the app's files. A test keeps the two the same.
- **Words that sound the same pass the check.** "chute" failed three takes because Whisper wrote "shoot" (R95); the
  check now reads both as one word, as it already did for "à" and "a" ([0046](0046-recorded-voice.md)). "plight", heard
  as "plate", got a pronunciation hint and started again from its first take.
- **Abbreviations said in full.** "4PL", "ARR" and "TTM" were heard as other words, so the voice now reads their letters
  one by one, and "$10M" as "10 million dollars" (`SAID_IN_FULL` in `tools/audio/spoken_lines.py`).

**The run.** 79,339 characters, retakes included. December stands at 1,027,911, so Google bills 27,911 of them: about
US$0.84. Whisper failed none of the clips in the end; it lists the doubtful ones to listen to.

**Consequences.** Every catalog card has its three English recordings: 9,696 of 9,696. The manifests name 14,853 clips.
The full library grows from 253 to 294 MB, as 0086 expected. The index of the recordings is complete too, which brings what a phone needs offline to 5.0 MB, so that budget goes from 5,000 to 5,200 KB. January still records 4,817 lines (362,672 characters): the
new cards' meanings in Portuguese and Spanish, all of French, and its narration. Six Portuguese and Spanish meanings wait
for a person to listen ([0053](0053-a-person-decides-a-doubtful-clip.md)).
