# 0246 Check authenticated staging responses in Full

**Current scope.** [0432](0432-weekly-security.md) requires evidence in both Full and Weekly security. [0488](0488-staging-browser-checks.md) adds local capture for commands on the Mac.
[0513](0513-verify-the-code-verify-staging.md) moves the check out of Full, after the staging deploy.

Accepted on 18 December 2026. Extends 0198, 0205 and 0207.

Give the manual Full run on main its own staging job. Without
`SCAN_HEADER_SECRET`, report a skip in the job and the release summary.
Otherwise require two working staging sessions and the expected roles.
Label each read with `x-fluent-scan`. Keep the firewall on. The header
grants no access. Never follow a redirect.

An administrator on staging can change accounts and request publication.
Keep credentials in one step with five fixed reads. Give ZAP only the
response security headers for each role through an offline archive.
This avoids a crawl, changes to accounts, a firewall exception and raw
traffic in a public repository. Publish only a short HTML summary per role.
A High finding, a failed check or incomplete evidence stops Full.

Record the observed generation. It can predate the candidate. These
passive checks complement the candidate tests in 0245 and cannot assess
other endpoints or actions. [0489](0489-weekly-staging-sessions.md) covers setup and recovery of the dedicated sessions.
