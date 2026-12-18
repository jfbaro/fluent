# 0241 Change the timing under high load

Accepted on 18 December 2026. Implements 0154 and section 14.4.

Use Off, On or Automatic on each site. A new address waiting over a
minute turns Automatic on, including mail still in line. Stay on until
fifteen minutes below fifteen seconds. Use the existing sign-in request
to set the resend interval and show the wait. Never name an account.

Only Full library marks bulk requests. Return a one-hour pause and keep
the verified files, including across worker restarts. If a card needs
one now it takes priority. No extra request before the first card.

A private save already goes straight to the learner store. Putting D1
in front of it again would slow ordinary days. Refresh load in the
background and pass it into the next rounds. The server asks for fifteen
minutes between automatic saves only after a complete round. Save now,
restores and unfinished transfers continue. Old clients cannot distinguish
an automatic save from Save now, or a library clip from study. Honour
ambiguous requests until the update arrives. This costs a little more
traffic during a spike and protects old phones from a false failure.

Move the sign-in request and its messages out of the launch path. The
launch budget stays at 135.75 KB compressed. Allow 204 KB for all learner
scripts and 72.5 KB for Admin to cover the four translations, timing and
controls. Permit staging to add its single mail slot first. Production
still requires the exact seven and one split.

**Normal-day measurement, 18 December.** A relayed code has no mail queue.
Reading its timing and counting it as a delivered email cost 255 reads
and 55 writes for a first sign-in and installation in the local check.
Use only the site switch in relay mode. Share the recent value between
requests to the same store binding. Count code use for deliverability
only where Fluent sends email. Keep the existing action limits.

The first pass still read 246 rows. Read only the sign-up switch for
the opening screen. Retire all but the previous code just before
inserting its successor in the same transaction. A first code then
has no earlier row to read. A refused or duplicate reservation leaves
the earlier codes alone. Keep both checks on verification.
