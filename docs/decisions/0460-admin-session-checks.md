# 0460 Confirm leaving Admin

Accepted on 21 December 2026. Extends [0185](0185-admin-decisions.md)
and [0229](0229-admin-workspace.md). The Worker still decides access
under 0022, 0029 and 0235.

After a lost connection the sign-in form could show while the account
was still open. On a shared computer someone could reload the page and
use it. An invitation confirmation could also leave an address on screen.

Remove the workspace and its messages as soon as the person chooses
Sign out. Ignore replies from that workspace, even if the server made
the change. Show sign-in only after the Worker confirms the exit. If the
answer is missing or unclear, say the session may still be open and
focus Sign out. Repeating this request is safe because logout also
confirms an already ended session. Leaving the page alone cannot end it.

If the opening check fails, offer Reload on the same section. A signed-out
answer still opens sign-in and a Google return can still complete.
Keep the existing prompts for an account without access.

Choose Admin labels at build time from the language in index.html.
Changing that language requires a build. Keep the translations in source
and include all four invitation messages in every build. This saves about
6.6 KB of compressed scripts before accounting for the new session checks.
