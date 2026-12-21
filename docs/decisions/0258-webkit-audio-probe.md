# 0258 Recognise a WebKit check past the end of a recording

Accepted on 18 December 2026.

In the test that starts another Listen pass, WebKit read a 3,601,372 byte
WAV, asked for bytes starting at 3,601,372 and then played the same file.
The last byte is 3,601,371. Retrying or changing the file would not fix
that request.

For that journey only, account for one WebKit console message when the
recording length, the failed range and the playing address all agree.
Keep every other error, including a failed read of the last valid byte.
The player and all its playback checks stay as they are. Remove this
exception when WebKit stops reporting the probe as a failed resource.

Amended on 21 December 2026. In the last missed expression Shuffle journey,
Full 50795273131 also saw the request start at 3,426,508 for a WAV of
exactly 3,426,508 bytes. The last 1,325,260 bytes were served. Verify
playback at each position in that journey too. Apply the same exact
checks and one message limit across the entire journey, even if checked
more than once (R471). No change to the player or to other journeys.
