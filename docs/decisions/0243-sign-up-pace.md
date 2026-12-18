# 0243 Leave new account pacing off until the owner needs it

Accepted on 18 December 2026. Implements the remaining admission controls
in 0154 and section 14.3.

Use one optional number in Overview. Zero means off. The daily cap counts
email codes, so it cannot limit Google sign-ups. Check a rolling minute
in the statement that creates an account instead. Use the existing time
index only when the owner sets a limit. There is no extra round trip on
success, and a refused invitation spends no seat. As with pausing sign-up,
the two sites have independent switches.

Ask a verified newcomer to try again in a minute. Keep their valid code
for an explicit retry without extending its deadline. An existing account
always bypasses this check. If Google itself is busy, offer a code.

Allow 204.25 KB compressed for the full learner script set to include
the two waits in four languages. Launch stays under its existing limit.
