# 0489 Give the hosted review its own staging sessions

Accepted on 21 December 2026. Amends [0246](0246-staging-response-checks.md)
and [0432](0432-weekly-security.md). The Chrome profiles and the short-lived
sample in [0488](0488-staging-browser-checks.md) stay separate.

A copied browser session stopped working when the person signed out.
The [hosted check](https://github.com/jfbaro/fluent/actions/runs/50858164379/job/156972596207)
received 401 before reaching Admin. Replacing both secrets by hand makes
the scheduled review depend on a person every week.

For each dedicated staging test account, start a separate Google sign-in
using [the normal handoff](0022-sign-in-with-google.md). The setup command
keeps its own handoff in memory. Check the configured address, role, Admin
access where required and the session returned by the first account read.
Pass only that newly issued Fluent session to the [GitHub CLI](https://cli.github.com/manual/gh_secret_set)
through standard input for the selected role in the main-only environment.
Never copy a browser session, hand off the owner's access or store a Google
credential. The marker grants no access.

The schedule uses the same five read-only requests. The weekly account
read extends [the existing session](0235-session-routing.md) with the
same token. No scheduled secret writes or new Worker login are needed.
The hosted session is still account access, including the privileges of
the test administrator. Protect changes to main, keep the environment
restricted and revoke access when retiring the checks or if exposed.
Revocation, blocking and 180 days without use still apply. A 401 stops
the check and identifies the one profile to set up again. Keep the
review incomplete until both profiles pass with fresh evidence.
