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

Amended again on 21 December 2026. After Previous in R223, WebKit asked for
byte 3,470,876 of a 3,470,876 byte WAV in Full 50804728180. The same URL
served the final 1,369,628 bytes. Prove that Previous stays paused, play
that selection and pause it again before opening the list. Apply the
one-message rule to this journey too. For all three journeys the address
actually playing must still be the selected address. A previous file can
remain current while the selection loads (R474). A paused file, a media
error or a clock still at zero cannot account for a failed request.

Amended a third time on 21 December 2026. The refused restart journey
(R179) failed Full 50858225577 the same way. WebKit asked for byte
3,470,876 of a 3,470,876 byte WAV after serving its last 32 bytes. Any
journey that plays a recording can meet this, so checking a few by name
only moves the failure to the next one. Apply the same exact checks to
every Listen journey, still once in each. Note the recordings while they
play, because a journey can leave or reload before the check (R491). A
recording that never played still cannot account for a failed request.
R179 now hears the fifth expression before it goes back.

Amended a fourth time on 22 December 2026. R179 failed in Safari on
pull request 414. Run 40 times on the same engine, it failed once:
WebKit asked for byte 3,426,508 of a 3,426,508 byte WAV, and the
journey went to the next expression half a second later, before that
one had played. So a recording also counts when WebKit was given its
last byte. Then the file was whole, and the failed request could only
be past its end. A recording that was neither heard nor read to its end
still cannot account for a failed request, and the limit stays one
message in each journey.

Amended a fifth time on 22 December 2026. The last missed expression
Shuffle journey failed in Safari on pull request 415. Its trace shows two
reads past the end 0.2 s apart, each of its own 3,470,876 byte recording,
and each after WebKit was given that recording up to its last byte. The
limit of one message in a journey refused the second. A plain audio
element with none of our code does the same: 2 reads past the end in 1,726
changes of recording, both of files already read to their last byte. So the
limit is now one message for each recording, with the same exact checks. A
failed read of bytes the file has, a second failure of the same recording
and a recording neither heard nor read to its end still fail the test. The
check also moves from Listen's own test file to every browser test, because
five other files play its recordings. No change to the player.
