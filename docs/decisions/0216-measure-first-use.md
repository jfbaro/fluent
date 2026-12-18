# 0216 Count setup work in the first install

**Accepted.** Amends [0203](0203-action-costs.md). Measure the local Admin list as well as sign-in. The cost fixture used to split the one-statement
triggers in 0011 at their inner semicolon. Keep each trigger together so the fixture uses exactly
the release migrations. Measure before setting limits.

Reuse the sign-in options on the email step so showing the current mode on Welcome does not add
a repeated request to that journey. Admission always reads the setting again at confirmation.
The local fixture reads two more rows on Admin security for rules and status, and three more on
Usage for the daily invitation counts. Give those measured reads explicit limits.

The first usage upload sometimes landed during reconnect. That made one of three fresh phones
write nine rows on reconnect and left a different number of rows in Usage and Health. Count that
upload in first install by waiting for its actual response there. Keep the previous reconnect
limits. This changes the local fixture only.

The browser's delayed check for the worker script can also land in Study. Wait for that request at
installation. The new assets and first upload bring setup to 37 reads, 31 writes and 68 requests
on the fixture. The additional day of usage costs one read each on Health and Usage. Leave the
existing study and reconnect budgets in place. Never contact a live server.
