# 0513 Full verifies the code; staging has its own check

**Accepted** on 21 December 2026. Amends [0198](0198-light-and-full.md),
[0207](0207-full-before-publish.md), [0246](0246-staging-response-checks.md),
[0486](0486-check-staging-steps.md) and [0488](0488-staging-browser-checks.md).

Full asked two unrelated questions in one run: is this commit right, and does the site
staging serves today answer well. The second one depends on two signed-in accounts, a
Mac, the firewall and the network. When one of them failed, an hour of green journeys
was lost with it (R486 to R490). It also looked at the wrong release: Full runs before
staging gets the commit, so it checked the previous one.

**`npm run test:full`** verifies the code. It needs no site, no account and no Mac: every
journey in both browsers, every rehearsal, Quality, security, licences and action costs.
Both sites still require it, whole and on its first attempt, for the exact commit.

**`npm run verify:staging`** verifies the release staging serves. Run it after the staging
deploy. The Mac checks both accounts first, as before, and starts the workflow Verify
staging. That run reads the public release and headers, repeats the five steps of 0486 with
both accounts and passes only when all of them saw the same generation. Its name carries
that generation.

**Production requires both**, and the pass of the outside check. The gate looks for a green
first attempt of Verify staging on main named after the generation staging serves now, and
reads its jobs and steps. That run must have started after staging's last deploy passed its
outside check. The generation alone is not enough: a deploy that changes only the Worker,
which sends the headers, keeps it (added on 22 December 2026). The panel in staging's admin
shows the same condition.

GitHub lists these checks under whatever commit main is at. They are not checks of that
commit, so they no longer count for or against it. The weekly review stays as it is.

The cost: the first staging deploy of a commit happens before its headers were checked with
an account. Staging exists for that, and production cannot take it until they were.
