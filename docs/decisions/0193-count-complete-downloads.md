# 0193 Count the whole update

**Accepted.** During the checks after #168, Chrome saw zero files even though the local Worker logged eleven. The test read the log as soon as the phone finished. The log can catch up later. When the test stopped before rolling back, Safari then started with the target files already cached.

Give each run its own target build. After the phone finishes, send a marker to the local Worker and wait until it appears in the log. Count only requests before that line. Keep the one to eleven file range, the checks for reused content and the offline launch. No change to the app, timeouts or retries.
