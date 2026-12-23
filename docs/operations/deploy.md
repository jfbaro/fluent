# Deploy and operate

Use [Routine release](#routine-release) for an existing site. For what the Cloudflare
account itself must look like, with the reason for each setting, see the
[Cloudflare account guide](cloudflare.md). Both setup and deploy
change the remote site. Each applies pending D1 migrations **before** switching
Worker code. A failed outside check cannot undo those writes.

Before either command check the intended account, site, exact commit, latest
[Full run](#testing-between-batches-and-before-release) and the site's migration
history. Compare the complete pending list with [the migration files](../../worker/migrations).
Confirm the owner knows about the invitation migration and that each pending change
is approved. Rehearse on staging first. A checkout cannot establish which migrations
have run on either site. After 0012 or 0022 a site's Worker cannot go back:
read [Rollback](#rollback) before you publish either.

| Migration after 0009 | What to verify |
| --- | --- |
| 0010 | Issue attempts have their own table and index. |
| 0011 | Invitations preserve the current sign-up choice. Check grants and a waiting code. |
| 0012 | [Learner stores](#learner-stores-0234) keep the source until transfer verification and retention finish. |
| 0013 | [Cleanup](health.md#daily-cleanup) closes each day before discarding detail. |
| 0014 | [Admin totals](#admin-totals-on-both-sites) initialise from existing data. Check size and time. |
| 0015 | [Mail](#mail-admission-0240) needs its queue, permits, stable site secret and minute trigger. |
| 0019 | Sent issue reports move from `issue_attempts` to `issue_reports` ([0491](../decisions/0491-issue-reports-in-pages.md)). Count `report:` rows before and reports after. |
| 0022 | Daily statistics move to each learner's store ([below](#daily-statistics-0570)). Deletes nothing. Note Admin › Usage and Health before and compare after. |
| 0020 | Reports gain `details` and `has_picture`, and `issue_report_pictures` keeps screenshots 60 days ([0523](../decisions/0523-report-form-screenshot.md)). Adds only; nothing moves. A Worker from before it ignores both. |

## Requirements

- macOS with Node 22 or newer (`node -v`), npm, Python 3.9+ and `ffmpeg` (audio only).
- A signed-in GitHub CLI that prints the run URL on manual dispatch, or access to Actions in the browser.
- Cloudflare Workers, private R2, D1, a SQLite Durable Object per active account, one
  for the statistics, and the Admin Analytics Engine binding. See the checks for each below.
- A verified sender for emailed codes, a Google client for normal Admin access,
  and the recording collection for a staging publish. Check provider limits
  and billing in the actual accounts before scheduling work.

## Sites and origins

| Site | Worker | Address |
| --- | --- | --- |
| Staging | `fluent-staging` | `https://staging.fluent.barolab.dev` |
| Production | `fluent` | `https://fluent.barolab.dev` |

These are the addresses in the operating plan. Check the site's deployment
record, configured hostnames, callback list and current generation before a change.
The learner, `/admin` and `/api/v1` share the address.

## Cost ceiling (decision 0019)

Keep R2 private. A request may read R2 at most twice. Only publishing writes
there. Check billing alerts, storage, provider quotas and the
[capacity measurements](scale.md) before raising limits. A budget alert by
itself cannot cap spending.

## First deployment

This is for a genuinely empty installation only. Preserve the original local site
files for an existing deployment. A missing deployment URL selects the bootstrap
path. Recover missing files before continuing. Never use setup to bypass a release
gate. [Run Full](#testing-between-batches-and-before-release) on the exact main
commit before setup on either site, including the first one.

```bash
cd ~/Documents/Fluent-app
npm ci
npx wrangler login                                    # opens Cloudflare in the browser; approve access
npm run setup:cloudflare -- --owner you@example.com   # your address becomes the first administrator
```

`setup:cloudflare` creates the D1 database `fluent-core` and the R2 bucket `fluent-objects`, writes
`.fluent/wrangler.production.jsonc` (git-ignored), applies migrations, builds, deploys the Worker named
`fluent`, stores three generated secrets (`OTP_PEPPER`, `SESSION_PEPPER`, `PUBLISH_TOKEN`; a copy of the
publish token is kept in `.fluent/publish-token`), adds the owner as the first administrator and publishes the first release.
It also configures Web Push keys, both scheduled triggers, Workers Cache, the
learner store and Admin analytics. Check the outside result and the site's
separate read credentials before relying on analytics.

The address is `https://fluent.<your-subdomain>.workers.dev`, with the admin at `/admin`.

Without a sending domain, sign-in runs in admin-relay mode (decision 0008): request a code on the phone, then
read it in `/admin` > People.

The admin itself takes **Sign in with Google** (decision 0022). An administrator who has signed in that way can add a
passkey (decision 0535), so set up Google first
([google-sign-in.md](google-sign-in.md)). If Google sign-in ever fails, break glass from the Mac:
`npm run admin:break-glass` lets the admin take an email code for one hour (`-- --minutes 30` for less), shows a
"Break-glass sign-in" form on `/admin`, and prints a relayed code after Send code. In email mode check the inbox.
`npm run admin:break-glass -- --close` ends the window early.

## Staging (decision 0063)

Staging has its own D1 `fluent-staging-core`, R2 `fluent-staging-objects`,
learner stores, keys, analytics dataset and people. After bootstrap, setup
can read the owner's address from the production deployment record.

```bash
npm run setup:cloudflare -- --staging
```

Setup creates or updates `.fluent/wrangler.staging.jsonc`,
`.fluent/staging-deployment.json` and `.fluent/staging-publish-token`.
It invites the owner and the dedicated outside-check account
`site-check@example.com`. Check the actual delivery method, human check
and sign-up controls in Admin. Use [Google setup](google-sign-in.md)
for both callbacks. Emergency access is site-specific. On staging
use `npm run admin:break-glass -- --staging`.

For an existing pair of sites, configure a new option on staging first.
Staging setup clears the previous pass and tests the site. Only a subsequent
staging **deploy** records a fresh pass. Production setup checks the commit,
Full, the live generation, that staging pass and Verify staging before copying the release.
Check parity again after configuration changes.

[Parity](../../tools/release/parity.mjs) compares configuration, secret names
and shared settings. `npm run check:parity` reports the differences. A staging
deploy stops if a required production feature is missing there. Other differences
warn on staging. Any reported difference stops a production deploy. It compares the
configuration each deploy writes, with the settings every deploy gives both sites,
so an older site file is no difference. A shared setting a site lacks only because
one of its own migrations, not applied yet, adds the other site's value (production
before 0011 has no invitation rules) names that migration instead of Admin: the
deploy applies the migrations, compares again and stops before the new Worker if
any difference remains (R601). Then the Worker before goes on serving. A migration
that would add another value stops before anything changes. Staging's pass lists
only what production's deploy refuses, which Publish to production reads.

| Keep aligned | Site-specific by design |
| --- | --- |
| Worker features, bindings, cron schedules, rate limits and secret names | Resource names and IDs, origins, site keys and people. Only staging holds `GITHUB_PROMOTE_TOKEN`. |
| `signUpDailyCap` and `invitationRules` | Sign-up mode, sign-up pace, High load, diagnostics, break-glass window, alert devices, samples and state |
| Admin analytics binding and mail admission | `fluent_staging_admin` and one permit on staging, `fluent_admin` and seven permits in production |

## Learners

In `/admin` > Overview, confirm who can join. Open lets anyone sign up. By invitation requires an
invitation for a new account. Paused stops new accounts. Existing members can still sign in under all
three modes. Changes to invitation rules apply to future grants. In admin-relay mode, signing up with
an email code still requires an administrator.

On a phone, Admin opens on Invitations. Send a personal invitation or a link for a group from there.
Ending a link stops new joins. Blocking an account ends its sessions and leaves its place taken.
Use People to unblock an account.

An invited person should join in the browser first, then choose Share > Add to Home Screen (iOS Safari)
or Install app (Android Chrome). If prompted, sign in again with the same account. After setup the
installed app opens offline.

Google sign-in follows the site's sign-up choice even in relay mode.
The relay code route requires an existing account. See the
[admission rules](../product/invitations.md) and [Google setup](google-sign-in.md).

## Protection against abuse (decision 0014)

- Configure Turnstile for each origin in use. Setup accepts `--turnstile-site-key`
  and `--turnstile-secret` together. Protect the secret from shell history and logs.
  Follow the staging-first setup procedure and check both enabled and unavailable
  cases. A failed challenge refuses the request. During a service outage only
  existing accounts can still request a code.
- Keep managed protections on. Check the Worker limits, network and browser
  controls, sign-in counters and daily cap in Overview. Check zone rules separately
  for each hostname. Keep the [staging scan](#security-scope-and-cloudflare-waf)
  inside the same protections.
- The cap counts codes for new addresses. Reaching it increments
  `code.newAddressCapReached` and signals the incident monitor. Check Health
  and configured [owner alerts](#owner-alerts-0242). The separate
  [sign-up pace](#optional-sign-up-pace-0243) covers new accounts by Google or code.

## Testing between batches and before release

See the [journey inventory, gaps and Safari exceptions](test-coverage.md) and decisions [0198](../decisions/0198-light-and-full.md), [0206](../decisions/0206-full-command.md) and [0207](../decisions/0207-full-before-publish.md). These checks do not deploy.

| When | Command | GitHub Actions | Allow for planning |
| --- | --- | --- | --- |
| Between batches | `npm run test:light` | Light → Run workflow | About 5 to 10 minutes in parallel |
| When a batch is complete | `npm run consolidate` | Where it is run, on clean main | About a minute |
| Every Monday | `npm run report:weekly` | Weekly report, on its own | Nothing: read it |
| Before either site changes | `npm run test:full` | CI on main | About 30 to 60 minutes plus queue time |
| After the staging deploy, before production | `npm run verify:staging` | Verify staging on main, started by the Mac | About 10 minutes |

Use actual run times for scheduling. A Mac runs the browsers in sequence. After `npm ci`, install them once with `npx playwright install chromium webkit`. Light runs locally or on GitHub. It checks all `@smoke` journeys plus a backup file restored on a second phone (R207) in each browser, with retries disabled. It covers first open, sign-in, Study, Listen, Library, Progress, Settings, offline use, Admin and one new release. Light cannot authorise publication.

Full verifies the code and needs no site or account ([0513](../decisions/0513-verify-the-code-verify-staging.md)). The command starts the manual CI workflow on GitHub and follows the returned run ID. Use a clean checkout at the current tip of main. If the CLI cannot return the URL or stops watching, open Actions and check the run and commit before starting another. The [release gate](../../tools/release/release-gate.mjs) checks the latest manual
CI run for that main commit, its first attempt, the required jobs and the commit's
checks. The **Full release summary** must pass. A pull request or Light cannot
supply that evidence.

Before production, the gate also requires a green first attempt of **Verify staging**
for the generation staging serves now, with its
[five security steps](../decisions/0486-check-staging-steps.md). A skipped step blocks
production. A new staging deploy or a Republish needs a new check. Full includes these checks.

- Formatting, types, unused code, unit tests and build. Four parts in each of Chrome and Safari. One update rehearsal for every listed generation in each browser.
- Lighthouse and size limits in `tools/quality/budgets.json`, headers, installability and the local outside check. Frame pacing and long sync are diagnostic reports.
- Dependency licences and per-action costs. Review the `dependency-licences` and `action-costs` artifacts. Missing or unreviewed terms fail. Separately reviewed build tools are pinned and cannot become runtime libraries (0202).
- On a temporary Worker with 1,000 synthetic accounts, compare D1 rows read and written, R2 reads and writes, requests and local CPU with `tools/quality/action-budgets.json`. CPU measures the local process during requests. Cloudflare bills its own measurement. Investigate changes before adjusting a limit (0203).
- Local permission, session, code, input and isolation tests. CodeQL, OSV-Scanner, Semgrep, zizmor, gitleaks, registry signatures and npm audit. See the `codeql-report` and `osv-report` artifacts for HTML. CodeQL blocks High and Critical findings and unclassified errors. OSV blocks any reported vulnerability.

### Local load test

Run `npm run load-test -- 10k` for the [separate local measurement](load-test.md).
It provisions disposable local stores, requires no Cloudflare login and
cannot authorise a release.

### Security scope and Cloudflare WAF

**Weekly security** runs on main every Monday at 06:17 UTC. It can also
run from Actions on main. It checks the repository including CodeQL and
OSV, runs local permission and privacy tests, and reads the public staging
headers and verified manifest before and after the header check. Public
checks run even when credentials are missing. The weekly summary requires
the public and authenticated checks to agree on the generation. Match that
release to staging, not to the SHA of the workflow.

The **Staging security** job in both Weekly security and Verify staging
requires authenticated evidence ([0432](../decisions/0432-weekly-security.md)).
The Mac command requires a fresh check before dispatch ([0488](../decisions/0488-staging-browser-checks.md)).
At staging deploy the outside check verifies the save policy and matches the served
generation, release ID and manifest to the build before recording the pass.

**On the trusted Mac.** Use Chrome and the GitHub CLI signed in with permission to
set secrets in the main-only `staging-security` environment. In the ignored
`.fluent/staging-check-accounts.json` file, set `learner` and `admin` to the two
distinct staging email addresses. Keep that file private. Never put passwords,
Google credentials or session values in it.

1. Run `npm run check:staging` to check only the two accounts and generation.
   The command starts no workflow and saves no evidence to GitHub.
2. For a signed-out profile, sign in to Fluent in the new Chrome window.
   Choose Google for Admin. Once the account is open, quit that separate Chrome
   instance with Cmd+Q. Signing out of Fluent would revoke the session.
   Chrome stores each profile in its own private folder under
   `~/Library/Application Support/Fluent/Staging checks`. Never share those folders.
3. Run `npm run verify:staging` on clean main after a staging deploy, or
   `npm run test:weekly` for the independent security review. Both include the account check. They use
   the existing profiles and ask for sign-in again only after a 401 on
   the opening account check. A wrong account or missing Admin access stops
   dispatch. Use `npm run check:staging -- --login admin` or replace `admin` with
   `learner` to reopen that profile and switch accounts. A firewall or service
   failure requires investigation.

The Mac verifies both email addresses, roles, Admin access and generation.
[Chrome's request context](https://playwright.dev/docs/api/class-apirequestcontext)
applies its own cookies. The [GitHub CLI](https://cli.github.com/manual/gh_secret_set)
receives only approved policy headers and release metadata through standard
input for the `STAGING_BROWSER_SAMPLE` environment secret. A dispatch carries
only its digest. The protected capture step accepts that sample for up to 15
minutes on the selected workflow, next [run number](https://docs.github.com/en/actions/reference/workflows-and-actions/variables), first attempt and commit. Another run taking that number invalidates the sample. It checks the
public generation and manifest again. Run these commands one at a time.
If the evidence expires or changes, keep the failed run and start a fresh
check. Never paste an old digest into the Actions form.

**Direct hosted checks.** The Monday schedule and direct Actions runs without
a browser sample cannot access the Mac. They require separately managed test
sessions as described below. Never use the owner's session in GitHub.
The candidate runs locally. Neither workflow deploys. Never run security
tests against production.

**Failure alerts.** The Actions summary links to the failed jobs. For a
private Telegram alert with only the run link, use the same repository
secrets as the outside health check, `TELEGRAM_BOT_TOKEN` and
`TELEGRAM_CHAT_ID`. Without both, do not rely on Telegram. Check delivery
on a failed run. A delivery error fails the notification step. Keep an
independent monitor for missed Mondays, cancellations and unavailable
Actions. Allow six hours for the scheduled run to finish. Manual runs
cannot demonstrate that the scheduler is working.

Use a separate [GitHub environment](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/deploy-to-environment)
named `staging-security`. Restrict it to main before adding secrets. Keep the
three direct-check secrets in that environment only. Do not use a Worker binding, a production
account, the owner's session, a Google credential or a publish token.

- `SCAN_HEADER_SECRET` is a dedicated random marker in printable ASCII without spaces.
  All five requests carry it as `x-fluent-scan`. Without it the authenticated job
  fails as **INCOMPLETE** before contacting staging or downloading tools.
- `STAGING_LEARNER_SESSION` and `STAGING_ADMIN_SESSION` are the session values
  for two dedicated test accounts. Each grants account access. Keep the test
  administrator separate from the owner. Revoke access if exposed or retired.

**Set up a hosted session** ([0489](../decisions/0489-weekly-staging-sessions.md)).
On the trusted Mac, use the same private account file as above. From current
main run `npm run setup:weekly -- learner` or `npm run setup:weekly -- admin`
for the role that needs access. Choose the matching test account in Google.
Wait for the terminal to confirm the new session. The command starts its own
Fluent sign-in. It checks the account and its renewal before saving just that
role's secret. No browser cookies or Google credentials are copied.

To verify hosted access, start **Weekly security** on main with the sample
field empty. Confirm both roles, the two offline checks, the reports and a
passing summary. A manual run tests the hosted path, not the Monday trigger.
The schedule needs no Mac. Weekly use renews the same session. There is no
secret to replace on each run. Signing out everywhere, blocking and 180 days
without use still end access. For a 401 on `/api/v1/me`, repeat setup for
only the affected role. For 403, check access and firewall events. For 429
or a server error, check service health before retrying.

**Cloudflare WAF skip rule.** Leave it disabled. A
[Skip action](https://developers.cloudflare.com/waf/custom-rules/skip/) can remove
protections from matching traffic. The marker identifies test traffic only.
Keep rate limits, authentication and managed protections in place on both
sites. If a read is challenged, review the staging security event and HTTP
status. A challenge stops the check. Never switch to another host.

Both capture methods check `/api/v1/me` for both roles, the learner page, the
Admin page and Admin Overview. GET only, no redirects. With the marker set,
missing sessions, the wrong role, a changed generation or an incomplete
response fail the run. The job passes only selected response headers to
[ZAP's offline import](https://www.zaproxy.org/docs/desktop/addons/import-export/automation/).
The [passive checks](https://www.zaproxy.org/docs/desktop/addons/passive-scanner/job-pscanwait/)
use one thread for the five responses and the final sample missing its content
security policy. In [a failed review](https://github.com/jfbaro/fluent/actions/runs/50862022028/job/156986108997),
parallel processing missed that control. A missing control still stops the review,
even if ZAP reports other findings.

[Nuclei](https://docs.projectdiscovery.io/templates/protocols/file) checks
the same three authenticated API responses with two local file rules
([0247](../decisions/0247-staging-cache-checks.md)). The rule
`fluent-no-store` reports High if a response lacks the `no-store` cache
directive. The second rule confirms that Nuclei read every file. Local
samples with and without the directive check both outcomes. Both tools
run without external network access. They share the five labelled reads.

Open the **staging-security** artifact in Actions. Choose the language
folder and the ZAP and Nuclei HTML files for each role. The files identify
the tool, role, generation, rules and risks. Inspect the [ZAP rule](https://www.zaproxy.org/docs/alerts/)
by number. High or Critical stops either review. Missing results or a tool failure
also stop the review. Keep raw traffic, cookies, response bodies and logs out of
artifacts. The checks cover headers only. See [the candidate tests](test-coverage.md#account-security)
for access controls and failed writes.

### When a check fails

Open the first failed case in its report. Keep its test name, commit, platform, trace and first error. Record the cause or label it unknown. Reproduce the failure in the smallest local case, fix it in a pull request and start a new complete Full run after merging. A retry of failed jobs, a partial run or green fragments from different runs cannot qualify. A new main commit needs its own Full. See R54 for a stalled generation 4 setup, R215 for stale update evidence and R220 for a variable card.

For an old-phone setup failure, open the matching `rehearsal-<browser>-<generation>` artifact.
The old release’s trace is under `rehearsal-base` beside `rehearsal-base.log`. The candidate’s
results are under `rehearsal-results` when it ran. A 503 on the first page before the local release
is ready is distinct from a stalled service worker after sign-in. See [0430](../decisions/0430-old-phone-install.md)
and [0433](../decisions/0433-wait-for-the-old-home-page.md).

## Routine release

A release goes to staging first, then to production ([0063](../decisions/0063-staging-before-production.md)). Use the Mac checkout with the recordings. If the exact commit already has a successful Full, use that run. The direct `publish:release` command accepts a local Worker only.

```bash
git switch main && git pull --ff-only
npm ci
npm run test:full                                 # once per release commit, wait for success
npm run deploy -- --staging --note "what changed"   # staging: deploy, then the outside check
npm run verify:staging                            # the security of what staging now serves
# then ten minutes on the iPhone, on https://staging.fluent.barolab.dev: docs/quality/iphone-script.md
```

Then press **Ask to publish to production** in staging's admin, under Releases
([0081](../decisions/0081-publish-to-production-from-staging.md)), and approve the run on GitHub
([0261](../decisions/0261-owner-approves-production-on-github.md)). Or run `npm run deploy -- --note "what changed"`
on the Mac at the commit staging passed. Both do the same.

After the release checks and site configuration, each `deploy` compares staging with production ([0077](../decisions/0077-staging-runs-like-production.md)):
staging refuses while it lacks something production has, production at any difference. Then it builds, applies new
migrations and deploys the Worker. Staging publishes the learner release built on the Mac (objects first, HTML
pointer last), verifies the live generation and runs `tools/release/check-site.mjs` against the site. That check
also signs the test learner in (after forgetting what it saved to its account at earlier deploys), studies a card,
saves that answer through Settings › Account and studies again with no network ([0143](../decisions/0143-the-deploy-check-starts-its-test-learner-afresh-and-proves-the-save.md));
a pass is recorded on staging with
its commit, release and any difference from production. Production builds for the Worker deployment but publishes the learner files
from staging. It copies the missing objects byte for byte, then runs the same outside check signed out and tells staging
what it now serves. A Mac and a Linux build of one commit differ, so this is the only way production gets what was
tested. A phone adopts verified files at a navigation.

Production refuses, before building, and says why, unless:

- this checkout is a commit on `main` as GitHub has it, with no uncommitted change. It need not be main's newest
  commit, so merging can go on during a release;
- every check on that commit is green and a single [Full run](#testing-between-batches-and-before-release) passed on it, including all eight journey parts and all required jobs.
- the update rehearsal passed on that commit from every production generation in `tools/release/upgrade-bases.json`,
  in Chrome and Safari, and production's live generation is one of them
  ([0108](../decisions/0108-every-release-is-rehearsed-on-old-phones.md), below);
- staging passed its check on the same commit, and still serves the release that passed;
- `npm run verify:staging` passed on the generation staging serves, started after the last staging deploy
  ([0513](../decisions/0513-verify-the-code-verify-staging.md)).

`deploy` reads the checks from GitHub with `gh`'s token when `gh` is signed in, or without one (60 requests an
hour). The outside check needs Playwright's Chromium on the Mac (`npx playwright install chromium`, once).

### The update rehearsal (decision 0108)

A phone on each production release that phones may still run takes the commit: opened offline right after the
release, the download cut off halfway, the new release under the old service worker, then the new worker, history
kept, offline again. From the last listed base it also republishes that release and this one, and puts
the previous `/sw.js` back as a Worker rollback would. The manual CI workflow runs this for every listed generation in both browsers.

- The [base list](../../tools/release/upgrade-bases.json) starts at generation 3.
  Generations 1 and 2 were owner-only and have no known build commits. Keep every
  listed base and its data readers. The last entry selects the extra rollback test.
- After every production deploy, add a line to `tools/release/upgrade-bases.json` with the generation the deploy
  printed and the commit, in a pull request. The next production deploy refuses until it is merged and the
  rehearsal has run on the commit to deploy. A Republish in production's admin makes a new generation too: add it
  with the commit of the release it republished.
- For release evidence start a fresh Full on main. A local rehearsal helps diagnose one base.
- For local diagnosis in a fresh clone without `worker/.wrangler`, run
  `node tools/release/rehearse-upgrade.mjs --from <commit of a base> --project chrome`.

### Publish to production from staging (decision 0081)

Staging's admin › Releases › Publish to production lists the checks and enables **Ask to publish to production**
once all say yes. It asks first, then asks GitHub to run the workflow **Publish to production**
(`.github/workflows/promote.yml`) for the commit and release staging passed. **Staging only asks.** The run waits
for your approval, and GitHub notifies you (the GitHub app and email, as your notification settings say). Open the
run, Review deployments, tick `production`, Approve and deploy. Nothing runs and no secret is released before that.
The workflow then runs `npm run deploy` for production, with the same gate, and takes about 15 minutes. The panel
follows it and links to the run: `gh run list --workflow promote.yml --limit 3`.

To withdraw a request, reject it in Review deployments (or cancel the run). A new request waits until the old one is
approved, rejected or cancelled. If the release on staging changed since the request, the approved run refuses
and says so: ask again. If production has a bug, the fix goes through staging and the same approval; the Mac deploy
below stays as the emergency way out ([0261](../decisions/0261-owner-approves-production-on-github.md)).

Set it up once, on the Mac, in Terminal (`gh auth login` first if the GitHub CLI is not signed in):

```bash
npm run setup:promote
```

It opens two pages in the browser, one after the other, and lists what to click in each:

1. **Cloudflare** (My Profile › API Tokens): Create Token › **Edit Cloudflare Workers** › Use template, then
   Permissions › + Add more › Account › **D1** › Edit; Account Resources: your account.
   Continue to summary › Create Token › Copy.
2. **GitHub** (a new fine-grained token, with its name, a year of expiry and **Actions: Read and write** filled in):
   Repository access › Only select repositories › `fluent`; Generate token › copy.

Paste each token only at its own hidden prompt. The script never reads or clears the
clipboard. On a machine without a browser, open the printed links yourself.
Check that only Fluent is selected and Actions has write access. The workflow check
is read-only and cannot confirm permission to publish ([0222](../decisions/0222-guided-promotion.md)).
Setup creates the GitHub environment `production` (only `main` may use it, and it asks you, as required reviewer,
to approve every run), stores the Cloudflare token, the account id and the site files there, and gives staging the
GitHub token as the secret `GITHUB_PROMOTE_TOKEN`. It reads the environment back and stops if it is not set so.

To set only the approval, with no tokens, run `npm run setup:promote -- --approval`. By hand: GitHub › fluent ›
Settings › Environments › `production` › Required reviewers, add yourself (leave "Prevent self-review" off, you are
the only maintainer), turn off "Allow administrators to bypass configured protection rules", and keep Deployment
branches on `main` only.

GitHub keeps a copy of the site files (`.fluent/` configuration, deployment records and publish tokens). `deploy`,
`setup:cloudflare` and `setup:promote` send the new copy whenever they may have changed them. If a run says GitHub
holds older site files, run `npm run setup:promote -- --share` and press again. To replace a token, run
`npm run setup:promote` again. To turn the button off, `npx wrangler secret delete GITHUB_PROMOTE_TOKEN --config
.fluent/wrangler.staging.jsonc`.

Recorded audio is not in git: a staging `deploy` uploads every clip the audio manifests name from `audio/app/` (or
`$FLUENT_AUDIO_DIR/app`), only those R2 does not have yet, and stops if one is missing
([listen-recordings](../audio/listen-recordings.md)). Deploy staging from the machine that holds the clips.
Production copies the clips it lacks from staging's bucket.

Setup creates the Web Push keys. A Mac deploy can add them to an older site
that lacks them. Promotion on GitHub requires them in advance. Preserve
`VAPID_PRIVATE_KEY` and its public key so existing subscriptions keep working.
Keep the one-minute schedule, which sends reminders and rescues mail, and the separate
ten-minute schedule for maintenance.

## Rollback

**The learner's page can go back. The Worker goes forward.**

| What misbehaves | What to do |
| --- | --- |
| The learner app: a screen, study, Listen | Admin › Releases › [Republish](#republish-an-earlier-release) the generation before. Phones take it as they take any release |
| The Worker: sign-in, saving to the account, reminders, Admin, `/sw.js` | [Publish a fixed version](#when-the-worker-misbehaves) |
| The deploy stopped after the migrations, before the new Worker | The Worker before goes on serving. Find why it stopped, then run the same deploy again. Do not undo a migration or restore D1 |

### When the Worker misbehaves

An installed app does not wait for you. It opens, studies and plays what it has downloaded without the Worker. Ratings
stay on the phone until they are saved, and statistics for 30 days. New visitors, sign-in, reminders and Admin do wait.

1. Keep the first evidence: Admin › [Health](health.md), Workers Logs, the generation and the commit.
2. If new accounts make it worse, pause sign-ups in Admin › Overview. People who have an account still sign in.
3. Find the change that did it. On a branch from `main`, take that change back or fix it, with a test that fails without
   the fix. Never take back a migration, a class, a binding or the code that reads what already moved.
4. Follow the [routine release](#routine-release): Full, staging, `verify:staging`, then production. A hurried fix that
   skips one of them has no way back either.

Cloudflare refuses to put back a Worker from before a change of Durable Object classes
([its limits](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/#limits)). Fluent has made
two: `learner-v1`, with migration 0012, and `usage-v1`, with 0022. A site that has run one of them cannot return to a
Worker from before it, with `wrangler rollback` or in the dashboard. Deploying an older commit does not get around it:
Wrangler stops, because the site's file names a class that commit does not have. That is right: a Worker from before
cannot read what moved, sessions and progress with the first class, daily statistics with the second. Never delete a
class or its binding to get past the refusal. Deleting `LearnerStore` deletes every account's store for good.

Between two Workers with the same classes Cloudflare does allow `wrangler rollback`. It returns the Worker, `/sw.js`
and Admin, and leaves D1, the stores and the learner's page as they are. Nobody has rehearsed it on a real site, so
publish a fix instead.

So before production takes a release that adds a class, see on staging one daily cleanup (after 06:00 UTC), one
reminder, and Admin › Usage and Health with the numbers you noted before.

### Republish an earlier release

After the first release with [0220](../decisions/0220-upgrade-personal-expressions.md), use a learner
build that can open both account database versions. A page that requests version 1 cannot read a
converted `mine` library. If no compatible generation is available to republish, carry the reader
forward in a fixed release. Never reset a library to make an older page open.

For an already served, compatible learner release, Admin › Releases › Republish
creates a higher generation using the earlier content. Record that generation
in the base list. Check a saved library and an offline launch. Republish does
not revert the Worker, `/sw.js`, D1, a learner store or a secret.

If a reader, binding, session format, mail consumer or cleanup contract would
be lost, keep the current Worker and release a compatible fix through staging.
The rehearsal exercises page and service worker recovery in a local environment.
It cannot prove a server downgrade safe for live data. Keep the original stores,
queued work, signing keys and immutable files.

An unconfirmed learner can recover to the previous verified release after
repeated failed starts. See [recovery](../architecture/cache-offline-release-spec.md).
A fixed `/sw.js` can reach the phone through the browser even when the page
cannot start. Never send `Clear-Site-Data`, unregister the worker remotely or
redirect `/` or `/sw.js`.

Never empty or recreate the `publications` table, on either site. A phone ignores a generation lower than the highest
it has seen (a stale answer must never take it back), so a table that started again at 1 would be ignored by every
installed app until it passed the old number (decision 0106). If the database ever has to be rebuilt, publish the
first release above the last generation the site served.

## A phone that seems stuck on an old version

Use Settings › About Fluent › Check for updates. Record the origin, displayed
generation, release in Admin and message about connection, space or download.
A ready release applies on navigation. Study can reload after five minutes away
if the learner has not resumed interacting. New public releases require no
account. Older clients may ask for sign-in. Check the origin and generation
before investigating a stale response. Keep the installed data in place.

## Email codes through Resend (decision 0107)

Codes are relayed by an administrator until a domain is verified in Resend. Resend's own test address
(`onboarding@resend.dev`) delivers only to the Resend account's inbox, so learners need a domain of yours.

1. Use an authorised sending domain and check access to its DNS.
2. In Resend, Domains > Add domain: a subdomain kept for Fluent, such as `fluent.yourdomain.dev` (Resend advises a
   subdomain, so Fluent's sending reputation stays apart from your own mail). Choose Sign in to Cloudflare to add the
   DNS records for you, or add them by hand (DKIM as DNS only), then Verify. It usually takes minutes.
3. In Resend, API Keys > Create API key: name `Fluent`, permission Sending access, domain the one from step 2. Copy it
   and, without pasting it anywhere else, save it on the Mac:
   `mkdir -p ~/.config/fluent && pbpaste > ~/.config/fluent/resend-key && chmod 600 ~/.config/fluent/resend-key`.
4. For an authorised delivery test use a separate test team and your own reachable
   mailbox. Supply the verified sender and recipient to
   `npm run email:test -- --to "$TEST_MAILBOX" --sender "$TEST_SENDER" --resend-key-file "$TEST_KEY_FILE" --language pt-BR`.
   This sends real mail. Keep that team's credentials separate from both sites.
5. Staging first: `npm run setup:cloudflare -- --staging --sender auth@fluent.yourdomain.dev`, then
   `npm run deploy -- --staging --note "Email codes"`, and sign in on staging with an email code.
6. Production, the same way (it asks what a production deploy asks):
   `npm run setup:cloudflare -- --sender auth@fluent.yourdomain.dev`.
7. In Overview set the shared daily cap against the team's actual remaining allowance.
   Leave room for both sites, retries and codes for existing accounts. The separate
   [mail permits](#mail-admission-0240) limit concurrent delivery attempts.

Keep Resend's open and click tracking off on the sending domain (its default; Domains > the domain > Configuration shows
"Enable tracking metrics" while it is off). Open tracking adds an image to the email and click tracking rewrites its
links, and the sign-in email promises neither ([0147](../decisions/0147-the-code-emails-header-and-tracking.md)).
`npm run email:test -- ... --origin https://fluent.yourdomain.dev` sends the `OTP-Token` header too; Gmail's Show original
lists it.

For a real delivery, check Show original for SPF, DKIM and DMARC passes for Fluent’s
sender, the header bound to the requesting origin and both parts of `multipart/alternative`.
Check each decoded part for the verification label followed by the code on a separate line.
There should be no other digits in the copy, hidden preview, tracking image or link.
Check the Gmail app for its own Copy code card. Keep the code and message source private.
[Google’s sender guidelines](https://support.google.com/mail/answer/81126) cover authentication.

To go back to relayed codes: `npm run setup:cloudflare -- --otp-delivery admin-relay` (staging first).

## Own domain ([0123](../decisions/0123-fluent-has-its-own-address-and-the-old-one-stays.md))

Each site answers at one address, in the owner's domain. The free workers.dev address serves a site only while it has
no domain, or until its domain has answered once; the next deploy then turns it off
([0500](../decisions/0500-each-site-has-one-address.md)). A phone keeps an installed Fluent under the address it came from, so
once real learners use an address, never redirect it, remove it or change it.

Production is `https://fluent.barolab.dev`, staging `https://staging.fluent.barolab.dev`. Configure both as Custom
Domains. Check certificates on each, starting with staging.

**Before.** The domain is in this Cloudflare account. In DNS > Records, the names `fluent` and `staging.fluent` must
have no record of their own (Cloudflare refuses a Custom Domain on a name that has a CNAME). The email sender's
records live under other names (`send.fluent`, `rsend.fluent`, `resend._domainkey.fluent`, and `_dmarc` at the root) and are not touched.

**On the Mac**, use the reviewed main commit with Full passed and the site's pending
migrations checked. Keep callbacks and any Turnstile hostname list in sync before
testing the new origins.

```bash
npm run setup:cloudflare -- --staging --domain staging.fluent.barolab.dev
```

Setup configures the domain and `PUBLIC_ORIGIN`. It waits for the new address before
saving the new deployment URL and publishing the learner. If the wait fails, check DNS,
the certificate and Worker deployment before resuming. Earlier steps, including
migrations, may already have run.

1. Google Cloud > Clients > the OAuth client > Authorized redirect URIs: add
   `https://staging.fluent.barolab.dev/api/v1/auth/google/callback` and
   `https://fluent.barolab.dev/api/v1/auth/google/callback`. Under Branding, the application home page and privacy
   policy can now be `https://fluent.barolab.dev/` and
   `https://fluent.barolab.dev/privacy`, with `barolab.dev` under Authorized domains.
2. `npm run deploy -- --staging --note "Own domain"`: setup on staging cleared its pass, so staging passes again.
   Open `https://staging.fluent.barolab.dev/admin/`, sign in with Google, and study a card on a phone.
3. `npm run setup:cloudflare -- --domain fluent.barolab.dev` (it asks what a production deploy asks: main, green, passed
   on staging) and `npm run check:parity` (no differences).
4. If the human check (Turnstile) is on: Cloudflare dashboard > Turnstile > the widget > Hostnames: add both new names.
   If challenged, inspect the security event and response. Keep protections active.
5. Ko-fi, when its webhook is turned on: the webhook address is `https://fluent.barolab.dev/api/v1/webhooks/ko-fi`.
6. Deploy each site once more: that turns its workers.dev address off. Open the site and update an older installation.

**Cloudflare's analytics beacon.** A name on the `barolab.dev` zone goes through Cloudflare's proxy, and when Web
Analytics' automatic setup is on for that zone, Cloudflare adds its beacon (`static.cloudflareinsights.com/beacon.min.js`)
to every page at the edge. workers.dev does not get it. Fluent's Content Security Policy keeps that script out, on
purpose, so Chrome logs a refusal, and the outside check would have counted it as a script error. It now skips that one
refusal (the beacon script and nothing else) and prints a line saying so; any other script error, other refused script or
other policy refusal still fails it.

Use a [Configuration Rule](https://developers.cloudflare.com/rules/configuration-rules/settings/)
with only **Disable Real User Monitoring (RUM)** enabled. Match exactly
`(http.host in {"staging.fluent.barolab.dev" "fluent.barolab.dev"})`: both sites, because the same policy
refuses the script on each. Check the public HTML for the
absence of the beacon and the console for refusals. Leave zone settings,
compression and the script policy alone ([0456](../decisions/0456-staging-beacon.md), widened to both
hostnames by [0530](../decisions/0530-cloudflare-settings-are-written-down.md)).

**The first workers.dev addresses.** `https://fluent-staging.jfbaro.workers.dev` and `https://fluent.jfbaro.workers.dev`
go off with each site's next deploy after 0500. Before it, check that the owner's own phones run the copy installed from
barolab.dev: a copy from workers.dev still opens offline but no longer updates. After production's deploy, remove the two
workers.dev redirect URIs from the Google OAuth client, and the two host names from Turnstile if it is on. To bring one
back in a hurry, enable workers.dev under the Worker's Settings > Domains & Routes; the next deploy turns it off again.

## Local development

```bash
npm install
npm run dev -- --owner you@example.com     # http://127.0.0.1:8787 and /admin; codes print in the terminal
```

## Support Fluent on Ko-fi

1. In `apps/learner/src/lib/support.ts`, set `kofi` to your Ko-fi page name (and `pixKey` if you want Pix too),
   then deploy, staging first. The line at the bottom of Settings appears once one of them is set (decision 0013).
   Fluent's page is `jfbaro`. After a change to `pixKey`, run `npm run render:pix-qr` and commit the QR code it
   draws (decision 0080).
2. On Ko-fi, open More › API › Webhooks, set the webhook URL to `https://<your address>/api/v1/webhooks/ko-fi`
   (production: Ko-fi takes one URL), open Advanced and copy the verification token.
3. `npm run setup:cloudflare -- --staging --kofi-token <token>`, then the same without `--staging`, so both sites
   have the secret (decision 0077). Tips then appear in `/admin` › Overview.

## Usage statistics

Admin › Usage offers 7, 30 or 90 days. Learner detail and raw JSON exports
cover at most 30 days. Older daily totals are anonymous. Returning and stopped
groups use retained account summaries. Uploads are normally daily when enabled.
The displayed generation groups installations (0230). See [Health](health.md)
for faults, issue attempts and the last cleanup.

### Admin totals on both sites

[0237](../decisions/0237-admin-analytics.md) adds migration 0014 after 0013.
It builds the first counts from existing rows. Check the current database
size and rehearse that migration on staging before moving traffic. For
large imports see [section 15.4](scale.md#154-admin-totals-step-b).
Migration 0022 later moves the daily reports ([0570](#daily-statistics-0570)). Keep the original usage and return
tables until the [backlog](../backlog.md) says to drop them.

Setup and deploy bind `ADMIN_ANALYTICS` and set `ADMIN_DATASET` together.
Staging writes to `fluent_staging_admin` and production to `fluent_admin`.
Check that Workers Analytics Engine is enabled for the account. Provide
each Worker with the same two secret names through the normal release process.

- `ANALYTICS_ACCOUNT_ID` is the account's 32-character lowercase hexadecimal ID.
- `ANALYTICS_TOKEN` is a separate, revocable read token for that site with
  [Account Analytics Read](https://developers.cloudflare.com/analytics/analytics-engine/sql-api/)
  limited to the account. Its scope covers account analytics. Never give it
  to a browser, put it in Git or reuse a deploy token.

Run parity. After the ten-minute cron and ingestion, open Overview and Usage
as an administrator on staging. Check the response header `X-Fluent-Analytics`
on both requests. Expect `analytics-engine` and compare the figures before
and after a revised test upload. `d1` means exact fallback. If it persists,
check the binding, dataset, secrets, cron and API availability. Revoking the
read token leaves the original data and counters intact. Keep the Full and
staging gates for any release.

## Tests

Pull requests run quick checks, security, smoke and [every journey of the areas they touch](../decisions/0511-journeys-of-the-area.md). Use [Light and Full](#testing-between-batches-and-before-release) for batches and releases. The full
list is in [architecture](../architecture/README.md#checks). Browser tests on your Mac need
`npx playwright install chromium webkit` once. `npm run test:browser` starts `npm run dev` itself (its output goes
to `build/dev-server.log`, where the tests read sign-in codes), or reuses one already running; then set
`WRANGLER_LOG` to that server's output. The recorded-audio tests run only when the release has recordings.

## What only a phone can prove

Install, offline relaunch and update on a real iPhone and Android phone; VoiceOver and TalkBack; the feel of
swipes, the edge swipe back and haptics; storage persistence. Follow [ten minutes on a real iPhone](../quality/iphone-script.md)
before asking for production. These are open in decision 0010. Once learners use
the app, Admin › Usage reports launch time and frames on time from their phones.

## Learner stores (0234)

Check migration 0012 on the intended site. Setup and deployment add the site's own
`LEARNERS` binding and the `learner-v1` SQLite class migration. Preserve both in the
site files and refresh the promotion bundle before promotion. Never delete the class.
On staging, use a test account with an existing save. Verify a clean phone restores
it with the original phone offline. Check the fixed outside account can start again.

The first sync or a scheduled copy freezes each account's D1 batches and verifies
the transfer. Count unfinished moves with `SELECT count(*) FROM progress_moves WHERE
verified_at IS NULL`. A long copy may take another attempt. The source stays for 30
days after verification. Do not clear a move to resolve an error.

The Worker cannot go back past this change ([Rollback](#rollback)). D1 only holds the pre-move copy.
If recovery is needed, first stop writes for that account, preserve its current store
and reconcile later batches before reopening it. Never restore D1 over newer saves.
Blocking is reversible and preserves the account. Permanent account removal
triggers `store_removals` in D1. The scheduled task retires the private store
and retries pending removals. Never delete an account as a recovery step.

Keep the same `SESSION_PEPPER` on each site across the change. Existing token-only
cookies find their account in D1 and switch at the next hourly renewal (0235).
Revoke through the running Worker. Changing D1 sessions alone leaves routed
sessions active. Keep the binding and session reader in every later version.

Apply 0013 before switching traffic to the Worker that reads daily totals.
Keep the existing ten-minute trigger on both sites. After 06:00 UTC check
[Health](health.md) for completion.

### Daily statistics (0570)

Setup and deploy add the `USAGE_TALLY` binding and the `usage-v1` class migration. Never delete the class: it holds
changes on their way to Admin's totals. Migration 0022 runs before the new Worker takes over, and both write
correctly in between. Each account's reports move the first time its phone reports afterwards. Follow the move with
`SELECT count(*) FROM usage_moves`.

After the deploy, open Admin › Usage and Health and compare with the numbers noted before: they are the same, plus
whatever phones sent meanwhile. `SELECT through FROM usage_settled` grows as phones report. If it stands still while
phones upload, look for `usage totals slice failed` in Workers Logs; nothing is lost meanwhile, because the changes
wait in the tally and in the stores.

The Worker cannot go back past this change: Cloudflare refuses it. If the new one misbehaves, publish a fixed version
([Rollback](#rollback)). If the deploy stops after the migration, the Worker before works on the new tables for as long
as it takes, and no account has moved yet.

## Immutable files (0238)

Setup and deploy enable Workers Cache on both sites. Check a hashed script
twice on staging for a hit. Run check:headers against staging. Also verify
that two signed-in accounts never share an API response and a new generation
still reaches an old installation. Keep the browser's copy of HTML private and
both service worker scripts out of the edge. Restore the previous setting on
both sites if needed.

The learner page is kept at the edge per language and address and purged by
every publication (0306). After a publication the publisher waits until `/`
serves the new generation. If that wait fails, publish the same release again:
it purges again. `wrangler tail` shows `learner page purge failed` with
Cloudflare's errors when a purge is refused.

Verify audio signed in and signed out on staging. A full recording uses the
named Cache API store only after access is checked. A remote block ends API
access immediately and new clip access within five minutes (0239).

## Mail admission (0240)

Migrate 0015 before switching code. Setup and deploy configure a separate
D1 queue and a one-minute rescue tick on each site. Verify seven production
permits and one staging permit, including retries. Use a separate test team
for the standalone operator preflight. Keep the OTP secret on each site
until all pending envelopes have cleared. Changing it makes them unreadable.
A rollback must keep the consumer until drained. Do not export queue bodies.

After each staging deploy, ask for a code at a real mailbox and sign in with it.
`check-site` cannot see this, because its learner's code is relayed. A failed
attempt shows in Workers Logs as `Mail attempt failed` with its kind.

Test with synthetic recipients on staging. Check that pending codes are
unusable, a repeated request keeps its place, retries share the pace and
the ten minutes start at acceptance. A quota refusal pauses delivery until
the next hourly probe or midnight UTC, whichever comes first. Review write
limits and the cost of storing pending mail before increasing any cap.

### High load mode (0241)

Overview on each site defaults to Automatic. On staging, choose On and
check the two-minute resend wait, Google, the Full library pause and Save
now. Return to Automatic. Other workers can take a minute to refresh.
Off disables the change in timing. The mail limit always applies.

### Owner alerts (0242)

Both sites use their own owner, reminder keys, Admin dataset and canonical
origin. Set the origin on each site for the full link to Health. On an
iPhone, add Admin to the Home Screen, sign in with the owner's Google
account and turn on Alerts on this iPhone in Health. Up to three devices
can receive alerts. The Admin worker only handles notifications.

For Telegram, start a private conversation with the bot. Set the Worker
secrets `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` on both sites.
Keep the same names in parity. Never put their values in a file or log.
A missing secret disables that channel. Staging messages begin with
“Staging”. The [Bot API](https://core.telegram.org/bots/api#sendmessage)
receives a short label, a count and the link to Health.

The separate GitHub watcher needs repository secrets of those two names
and the repository variable `FLUENT_WATCH_ORIGIN` set to the HTTPS site
origin without a trailing slash. Leave it unset until the health route
is live. Check both URLs every fifteen minutes. The watcher saves only
its last state in Actions cache. Cache eviction can repeat a warning and
[scheduled runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
can be late. It cannot write to Admin during an outage.

Health shows the latest state per kind even with no delivery channel.
A warning can repeat after an hour. A clear reading sends one recovery.
The ten-minute check uses changes in counters, so it needs two samples
for rates and an hour for code use. Missing windows are skipped. Check
the per-site monthly threshold (`RESEND_MONTHLY_LIMIT`, default 3,000)
against the actual team plan and other senders. No automatic spending.
Server errors are observed exceptions, five per interval. Database size
comes from D1 metadata. Phone errors use aggregate launch, script, boot,
save and audio counters. A failing outside release check reports only
pass or fail. A reporting failure cannot change a release gate.

Test with a private staging chat and a consenting device before relying
on either channel. Disable the watcher by clearing its origin and switch
off individual devices in Health. Removing both Telegram secrets on each
site stops Worker messages. Keep reminder keys in place.

### Optional sign-up pace (0243)

Overview accepts zero to leave account pacing off, or a maximum number
of new accounts per rolling minute on this site. It applies to both
Google and codes. Return to zero after the spike. A change to this
number never changes the daily cap or High load mode.
