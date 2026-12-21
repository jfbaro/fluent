# 0428 Interrupt the pack after the response starts

**Accepted.** Clarifies the test in [0351](0351-library-packs.md).

Full [50688631442](https://github.com/jfbaro/fluent/actions/runs/50688631442) counted three requests
for the interrupted pack in WebKit. The simulator closed a socket before sending headers. A browser
can replay a request on a stale connection before the service worker sees a failure.

Send a successful response with one of two promised bytes, then close the connection. Check that the
headers arrive and reading the body fails. Keep the exact two-request assertion and verify that only
complete recordings remain. No change to the app, its retry policy or test timeouts.
