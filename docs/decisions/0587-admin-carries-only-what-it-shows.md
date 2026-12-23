# 0587 Admin carries only the words and the styles it shows

**Accepted** on 23 December 2026. Extends [0192](0192-compact-release.md) and [0229](0229-admin-workspace.md).

**Context.** Admin opens in English, chosen when it is built, and its other translations stay in the source
([0229](0229-admin-workspace.md)). Two lists of words still reached every computer in four languages: the owner
alerts and Copy ID. They were read from a table by the language's name, and the build cannot tell which row will be
asked for. The design tokens are one file for both apps, and 46 of the 103 custom properties in Admin's styles were
never read there. Admin's scripts stood at 77.9 KB of 78, and its styles at 9 of 9.

**Decision.** Every list of Admin's words chooses between English and the rest, so the build drops the rest. The
invitations are the exception: they go out in the invited person's language, so all four stay. A build step
(`apps/admin/read-tokens.ts`) leaves out of Admin's styles every custom property that no file of Admin or of the shared
code names. The tokens stay one file, and nobody has to remember which app uses which.

**Proof.** Without the custom properties, the styles before and after are the same, byte for byte, and no name that is
read lost its value. One test builds Admin and finds no word in another language outside the invitations. Another finds
no token of the learner's in Admin's styles, and every token that Admin reads.

**Consequences.** Scripts fall from 77.9 to 75.7 KB gzipped and styles from 8.9 to 8.5. The scripts' limit comes down
from 78 to 77. A custom property whose name is put together in code would not be found: write the whole name, as
everywhere today. The learner's styles read all but 7 of theirs, so the step is not worth having there.
