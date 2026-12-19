# 0300 Keep Translate in place on long cards

Accepted on 18 December 2026. Keep [0118](./0118-translation-assistance-in-english.md)
and the word fitting rule in 0159.

[Safari on 76f4c0e6](https://github.com/jfbaro/fluent/actions/runs/50426902729/job/155591184099)
moved Translate down 38 points on “loom large” at 130%. When the button changed
its label, the word check briefly narrowed the whole card back. One line
disappeared. Safari moved the scroll position and kept it when the line returned.

Measure the paragraphs on their own. The other body labels are already paragraphs.
Check both directions at the reading width that reproduced the jump.

The [licence job](https://github.com/jfbaro/fluent/actions/runs/50426902729/job/155590594446)
also stopped while fetching the repository. The licence check had not started.
Keep its limit and run the whole suite on the new commit.
