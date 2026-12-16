# 0153 A full tap target and another try for a sign-in code

**Accepted, 16 December 2026.** The email field includes its icon and padding. One number
input covers the six cells, preserving AutoFill, paste and the number keyboard (0121, 0147).
The row is at least 48 pt tall. Each digit can grow until it would crowd its neighbours.
The links below take as many lines as they need.

After a connection failure the phone has no answer about the code. Keep it in memory on
this screen, dismiss the keyboard and offer Try again. Retrying takes a tap so coming
online never spends an attempt in the background. A rejected or expired code still clears.
A successful resend also clears the old code. The server still enforces expiry and attempt
limits (0014), including when a reply was lost after the first request arrived.
