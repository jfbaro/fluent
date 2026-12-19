# 0049 A link to Fluent's source code in Settings

**Status.** Accepted. Recorded on 13 December 2026.

**Context.** Fluent's repository is now public. The owner asked for a link to it at the end of Settings, near the
support line ([0013](0013-support-the-creator.md)). Settings › About already reports an issue on GitHub
([0044](0044-share-fluent.md)); the repository's address is written once, as `REPOSITORY_URL` in
`apps/learner/src/lib/usage/report.ts`.

**Decision.**

- The last line of Settings, small and centred under the support line, reads "Source code on GitHub" in the
  interface language and opens `https://github.com/jfbaro/fluent` in the browser. It shows even while the support
  line is hidden.
- Like the support line, it never appears during study, and nothing from GitHub runs inside Fluent. It is not
  counted in usage statistics.
- Both lines use the secondary ink, which reads at more than 4.5:1 at that small size. The support line moves from
  the fainter third ink to it.

**Consequences.** Learners who care can see how Fluent is built. Offline behaviour and the Content Security Policy do
not change.
