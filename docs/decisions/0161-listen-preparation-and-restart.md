# 0161 Show preparation and keep the last place until sound starts

**First visit to the list.** [0501](0501-continuous-screen-changes.md) proposes a change here.
A slow read, a retry and a restart still report preparation. Saving the place is unchanged.

Accepted on 16 December 2026. Extends [0071](0071-listen-plays-one-long-playlist.md) and
[0128](0128-listen-starts-sooner-and-says-how-long-it-took.md).

Listen could look empty while reading the first index (OU02). Its existing translated preparation
message now appears as a status while the list loads, including retries and restarts. There is no timer,
animation or invented percentage. Cached lists can appear immediately.

Start from the beginning used to delete the last place before reading the new list (OU03). The new
pass now waits in memory. Only a playing event for its actual recording can replace the saved place.
Neither the phone's silent audio unlock nor replaying instructions counts. A failed or refused start
leaves Resume pointing to the previous expression, including after closing the app. There is no extra
confirmation on a successful start.
