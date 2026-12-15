# 0105 No accent choice until UK recordings exist

**Status.** Accepted. Recorded on 14 December 2026. Follows [0010](0010-parked-items.md), where UK audio is parked.

**Context.** Settings › Pronunciation offered US and UK, and under it said that UK recordings were not ready, so US
played. On 14 December 2026 the owner asked to hide UK, the choice included, until the UK recordings exist.

**Decision.** Pronunciation shows no accent choice and no note about UK. The code stays behind one flag,
`UK_RECORDINGS` in `apps/learner/src/lib/audio.svelte.ts`, off; it is turned on when UK clips are published. A learner
who chose UK before keeps that choice saved, still hears US, and Settings still says "US" with the speed, as R22
requires.

**Consequences.** Nothing to choose until there is something different to hear. The copy for the choice stays in
the four languages, ready for the flag.
