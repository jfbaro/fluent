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
