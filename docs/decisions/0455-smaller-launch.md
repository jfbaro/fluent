# 0455 Load screens when the learner opens them

**Accepted.** Extend 0075 and 0217. Amend the separate editor file in 0189.
Keep Study in the first download. Let Vite split Settings, Library with Progress
and the editor, and Listen setup with its preferences. Playback stays separate.
Opening a section now loads its neighbours too. The offline install still
verifies every file before switching releases (0039).

On the same catalog the launch scripts with the largest translation fell
from 138.6 to 120.7 KB gzip. Set the launch limit to 123 KB. The whole app
went from 22 scripts to 17. Splitting the styles made one 14.8 KB sheet into
11 totalling 18.8 KB, so keep one. Bytes alone cannot predict time to paint.

Check the compiled imports during assembly. Only shared code and vendor
libraries can be static dependencies of the entry. No screen can import the
entry, since its filename changes when another screen changes. In a pair
of builds an edit to About changed only Settings and the entry script.
Changing shared study state can still change eleven scripts (R215).
