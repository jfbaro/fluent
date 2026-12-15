# 0122 Fluent's code is open source, under the MIT license, and Support Fluent says so

**Status.** Accepted. Recorded on 15 December 2026. Amends [0049](0049-source-code-link.md) and extends
[0013](0013-support-the-creator.md) and [0080](0080-pix-in-support-fluent.md).

**Context.** The repository has been public since 13 December, and Settings ends with a link to it (0049). It had no
license, so the code could be read but nobody had the right to reuse it, and calling it open source would not have
been true. The owner asked to say, where the support line and the GitHub link are, that all of the app's code is open
source, because it gives people who might support Fluent a reason to trust it.

**Decision.**

- **MIT.** The owner chose the MIT license over AGPL-3.0 and over no license. `LICENSE` at the root holds it, in
  the owner's name. Anyone may read, copy, change and reuse the code, even in a paid product, as long as the
  copyright notice stays.
- **Only the code.** The expression catalog and its texts (`content/`), the audio recordings, and the Fluent name,
  icon and brand are not covered: all rights reserved. Files from others keep their own license, such as the Inter
  font (`packages/shared/src/fonts/OFL-Inter.txt`). The README says so. The copy says "the app's code is open source",
  never that all of Fluent is: the server and the recordings may one day live in repositories of their own.
- **In Support Fluent.** Right under the note, before Ko-fi and Pix, one line in the note's ink and one size smaller:
  "The app's code is open source. See it on GitHub", the second part in link colour. The whole line is the
  link and opens the repository in the browser. Copy key still shows as the note opens on a 390 x 844 phone.
- **At the end of Settings.** The last line, "Source code on GitHub" since 0049, now reads "Open source on GitHub".
- **In every language.** Both lines are in all four interface languages, in the interface language: "código aberto"
  in Portuguese, "código abierto" in Spanish, "open source" in French, as each language says it.
- Neither link is counted in usage statistics, as in 0049. Nothing from GitHub runs inside Fluent.
- **One size budget moves.** The learner scripts, all languages together, were at 165,820 bytes gzipped on main,
  180 under their 166 KB budget. The two lines add 220 bytes (eight short strings and the markup), 40 over. The
  budget in `tools/quality/budgets.json` moves from 166 to 167 KB. The launch scripts, which load one language, stay
  under their 120 KB.

**Why.** Sober and verifiable: a learner who wonders what an app does with their phone, or where a gift goes, can
read every line. MIT is the license most people know, and the parts that make Fluent valuable to learners, the
catalog and its recordings, stay the owner's.

**Consequences.** Code published under MIT stays under MIT for whoever copied it, even if the owner later changes
the license or moves part of the code to a private repository. Contributions from others would come in under MIT
too.
