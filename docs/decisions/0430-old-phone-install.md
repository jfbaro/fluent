# 0430 Finish the old phone’s installation before leaving Study

**Accepted.** Clarifies [0108](0108-every-release-is-rehearsed-on-old-phones.md) and keeps the single attempt in [0199](0199-light-journeys.md).

In [Full 50691983726](https://github.com/jfbaro/fluent/actions/runs/50691983726), Chromium timed out
setting up generations 5 and 9 before either met the candidate. The upload found no old-phone trace.
The logs cannot identify which operation stalled.

The test left the first page for Settings as soon as a card appeared. That can interrupt installation.
Wait for the old release’s own offline check before that navigation. Study as before and check again.
Give sign-in, installation, study and verification their own trace steps.

Keep the old checkout and phone private in temporary storage. Write only the test results and local
Worker log into the current checkout’s build folder, where the upload action can find them.
Keep all releases, browsers, history checks and time limits.

On macOS a second rehearsal could mistake the first Worker’s directory link for the directory itself.
Unlink only symbolic links. Release the two temporary links on exit, including after a failed run.
