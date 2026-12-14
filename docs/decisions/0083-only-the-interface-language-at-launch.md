# 0083 Only the interface language's copy at launch

**Status.** Accepted. Recorded on 14 December 2026. Amends [0036](0036-four-interface-languages.md) (where the copy
lives).

**Context.** All interface copy, in English, Brazilian Portuguese, Spanish and French, sat in one file and so in the
main script. A phone read about 25 KB (gzipped) of copy before its first screen, three quarters of it in languages
it never showed. After stage 2 of the new first open ([0079](0079-a-welcome-your-way-and-a-guided-first-card.md))
the scripts loaded before the first card measured 119.3 of the 120 KB budget, and the new-card level work (decision
0082) needed about 2.4 KB more.

**Decision.** English stays in `strings.ts`, in the main script: it names every key and is what a missing key falls
back to. Each other language is a module of its own beside it (`strings-pt-br.ts`, `strings-es.ts`,
`strings-fr.ts`), and becomes a script of its own. At start Fluent loads the phone's language while it reads the
account, and a signed-in learner's chosen language beside the content, and shows its first screen only once that
copy is there, so nothing appears in English first. A language chosen later in Settings replaces the old one as soon
as its script has loaded (a few milliseconds from the phone's cache); until then the old one stays. Copy that cannot
load leaves English on screen, never an error. Every language's script is part of the release, so a language picked
offline still works.

The launch budget now counts the main scripts plus the largest language script, because a phone loads one of them
before it starts.

**Consequences.**

- Before the first card: 101.8 KB on an English phone, 109.6 KB on a Portuguese one, 110.0 KB on a French one (was
  119.3 KB for every phone). Budget unchanged at 120 KB.
- Every script together: 151.4 KB, up from 145.1 KB, because each language is compressed on its own and no longer
  shares words with the others. The difference is downloaded in the background after the first card, when the
  release is kept for offline use. The budget for all learner scripts goes from 146 KB to 152 KB.
- A new string still goes into all four files, written for each language, not word for word. A key missing from a
  language shows in English; `strings.test.ts` fails on it.
