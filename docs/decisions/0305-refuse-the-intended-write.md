# 0305 Refuse the write the learner makes

Accepted on 19 December 2026. Keeps the offline and Undo guarantees of 0114 and 0115.

In [Full on 2b00d943](https://github.com/jfbaro/fluent/actions/runs/50483962208/job/155772284713),
Safari reported a full disk during progress sync. The test meant Undo to fail.
Both open the review history for writing. Sync opened it first. Undo then
succeeded and there was no error to show.

Have the test refuse the specific change to the store. Rating adds a review,
Undo deletes one and Hide puts a card. Leave sync running. Open a competing
transaction before Undo every time so the test covers that order on a fast
computer too. Keep checking the warning, the saved rating and the second tap.

These tests now depend on which IndexedDB operations Study uses. Review the
fixture if those operations change. The app and its data stay the same.
