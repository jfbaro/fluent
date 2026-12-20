# 0326 Let the player finish switching recordings before releasing the old one

Accepted on 19 December 2026. Extends 0051, 0071 and 0128.

When someone tapped Next quickly, WebKit asked for bytes 288050 to
384051 of a 4911338 byte recording after the player had changed the
address. Those bytes exist. This is different from the check past the
end in 0258. Keep reporting the error.

Give the next address to the same player immediately. Let the phone
finish reading the previous recording until the next one reports its
length or fails. Leaving Listen settles that wait too, so an interrupted
load cannot hold on to the old recording. There is no extra fetch,
timer, playback delay or change to the saved place.

Keep the test for going back after a refused restart. Also check the
order of the browser’s own events when moving to the next expression.
