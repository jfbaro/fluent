# 0146 The recordings are server data: never in Git, kept on the Mac, archived in Google Drive, served from R2

**Status.** Accepted. Recorded on 15 December 2026. Extends [0122](0122-fluent-is-open-source.md) and
[0046](0046-recorded-voice.md).

**Context.** The repository is public and its code is open source (0122). The owner asked to keep the recordings out
of it: they are the server's data, like the database, not part of the app. A check of the whole history found they
had never been committed. Git tracks six small MP3s: five synthetic tones the browser tests publish, and the welcome
card's clip (15 KB), bundled so the first card speaks offline. The 13,810 clips (460 MB) live on the owner's Mac and
in the R2 buckets, and the Worker serves `/audio/*` to signed-in learners only.

The check found a real gap instead. The lossless seed the clips are mastered from, with what the check found and what
a person heard, existed only on the Mac. The pipeline spec said it was archived in Google Drive; it was not. R2 holds
only the MP3s. Losing the Mac would have meant recording everything again, which takes months of free tier.

**Decision.**

- **Never in Git.** A unit test (`tools/quality/no-recordings.test.mjs`, so in the pre-push hook and in CI) fails if
  Git tracks any sound file other than the welcome clip and the test tones, and holds those to 16 KB each, so a real
  clip cannot pass for a tone. `.gitignore` also leaves out every WAV, FLAC and archive file. The manifests stay in Git:
  they hold each clip's digest, size and words, not its sound, and a release is built from them.
- **Three copies.** The Mac's audio folder has everything. Google Drive (the owner's free 15 GB, folder "Fluent
  recordings") holds the archive, the two newest. R2 holds what each release serves. Drive was chosen over a private
  R2 bucket because it is free and outside Cloudflare: a mistake on the Cloudflare account cannot take both copies.
- **One command each way.** `npm run audio:archive` writes `audio/archive/fluent-recordings-<date>.tar`: the seed as
  FLAC, the seed manifests, checks and verdicts, the character count, and the app MP3s the manifests name, with the
  SHA-256 of each. The owner uploads it after every recording session. `npm run audio:restore -- <file>` puts it back
  on a new Mac, checks every file, never overwrites one that differs, and decodes the seed to WAV, so the tools carry
  on where they stopped and `npm run deploy` works at once. A test records, masters, archives and restores into an
  empty folder and compares every sample.
- **A new voice later.** The owner may record everything again with a better voice, such as a future ElevenLabs
  model, so new learners hear it. Nothing here stands in the way: each voice already has its own seed folder
  (`audio/seed/<provider>-<voice>/`), the archive holds every voice, and the manifests name their voice. Publishing
  one is the usual run with `--provider` and `--voice` (`generate`, `check`, `master`), then `npm run deploy` through
  staging. `master` names the new clips in the manifests, so the next release lists them under new digests. Every
  phone, new or installed, plays the new voice from that release, downloading each clip as it studies; a phone still
  on the old release keeps the old clips, which stay in R2 because publishing never deletes an object, and
  the service worker drops the old ones it holds once no kept release names them. Until a new clip exists, the card
  falls back to the device voice, as today (0006), so record the whole catalog before the switch. Offering learners
  a choice of voice would be a new decision.

**Why.** Sober and safe: the open-source code stays separate from what makes Fluent valuable (0122), and the one
copy that could not be rebuilt now has a second home that costs nothing.

**Consequences.** The owner uploads one file to Drive after each recording session; nothing reminds them but the
archive command's last line and this record. The archive grows with each voice (the seed as FLAC is about half its
WAV size). The welcome clip stays public in Git, as it is in every copy of the app.
