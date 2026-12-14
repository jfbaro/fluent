# 0086 A published clip says what its card says

**Status.** Accepted. Recorded on 13 December 2026. Amends [0046](0046-recorded-voice.md) (recording order, what
`master` publishes, and when each language is recorded). Amended by [0092](0092-one-paid-run-for-english.md): the
English lines of the table below were recorded on 14 December.

**Context.** Until catalog v10 ([0085](0085-catalog-v10-is-the-published-source.md)) the catalog only grew after its
recordings were made. v10 changes the words of 359 cards that had recordings, drops others and adds 757. Two things
followed. The manifests named a clip by its card alone, so an edited card would have shown its new words and played the
old ones. And v10 needs about 537,000 characters more, while December had 97,907 left under the tool's brake of
950,000 ([0026](0026-free-tiers-only.md): nothing is paid for).

**Decision.**

- **Only clips that say what the card says now.** `master` leaves out of both manifests every clip whose words differ
  from the catalog's, and every clip of a card that left it. Until it is recorded, the phone's own voice reads the line
  in Study ([0006](0006-device-voice-until-recordings-exist.md)), and Listen leaves the card out and says how many it
  left ([0050](0050-listen-on-the-phone.md)).
- **Old words first.** Under the monthly cap, `generate` records the clips that say old words before any line with no
  clip, then card by card as before. A card that had its recordings gets them back first.
- **English first for new cards.** Study needs three English clips a card; the meanings in Portuguese and Spanish
  serve Listen only, so they wait with French for January.
- **Nothing recorded is deleted.** Retired cards keep their recordings on the owner's Mac (`audio/seed`): recording
  them again would spend the free tier, and the 125 idioms that came back with v10 needed no new recording for it.
  Leaving the manifests is what saves room on phones.
- **Hints before recording.** The Latin and French expressions, misread words and acronyms of v10 got their IPA
  ([section 3 of the specification](../audio/audio-pipeline-spec.md#3-how-each-kind-of-line-is-read)) before the run.
- **Manifests are replaced whole.** A build that reads a manifest while `master` writes it gets the old one or the new
  one. The lossless copies follow a clip that is recorded again.

**The December run.** On 13 December 2026: all 455 clips with old words, then 1,016 clips of new cards in English,
96,479 characters with 4 retakes, none of them paid for. Whisper passed 1,412 of the 1,471, lists 59 to listen to and
failed none. The manifests name 13,596 clips, every one on disk with its digest, none with old words.

| | Lines | In the app | Failed three takes | To record in January | Characters |
| --- | ---: | ---: | ---: | ---: | ---: |
| English, Study's three clips a card | 9,696 | 8,439 | 2 | 1,255 | 78,380 |
| Portuguese meanings | 3,232 | 2,472 | 3 | 757 | 52,447 |
| Spanish meanings | 3,232 | 2,472 | 3 | 757 | 60,342 |
| French meanings | 3,232 | 0 | 0 | 3,232 | 246,288 |
| Listen's narration, four languages | 284 | 213 | 0 | 71 | 3,595 |
| All | 19,676 | 13,596 | 8 | 6,072 | 441,052 |

**Consequences.** Until January, 421 of the 3,232 cards have at least one English line read by the phone's voice, and
Listen leaves out the 757 new cards in every language. The 441,000 characters left fit January's free tier in one run, from 1 January 2027
(Pacific time), and then every line has been recorded; the 8 that failed three takes wait for a person to listen
([0053](0053-a-person-decides-a-doubtful-clip.md)). The full library is 253 MB now and about 294 MB then; with all of
Listen in one more language it stays under 440 MB, inside the 500 MB target. Only a phone that plays all of Listen in
every language could pass it (about 700 MB).
