# Deploy and operate

**Migration required for invitations.** Before a release with 0212, stop and confirm the owner knows
that `0011_invitations.sql` is pending. Check migration history on each target. Apply it before the new
Worker through the normal migration procedure. It leaves the current sign-up mode in place. Never infer
that a different pending migration has approval.

**Migration for Health (0150).** Check `0010_issue_attempts.sql` separately before release. It creates an independent table and index. It can run on either side of 0011. Both must be present before serving the new Worker.

## Requirements

- macOS with Node 22 or newer (`node -v`), npm, Python 3.9+ and `ffmpeg` (audio only).
- A signed-in GitHub CLI that prints the run URL on manual dispatch, or access to Actions in the browser.
- A Cloudflare account. Workers Free, D1 and R2 are enough for an invitation-only audience. Open sign-up needs
  emailed codes, so a domain verified in Resend, on its free plan (decisions 0008, 0014 and 0107).

## Current state of the account (13 December 2026)

- The Worker `fluent` is live at `https://fluent.jfbaro.workers.dev`, with the admin at `/admin`.
- D1 `fluent-core` (id in `.fluent/deployment.json`) has migrations 0001 to 0007 applied, and the owner is an
  administrator. Study reminders have their keys and 10-minute schedule (decision 0024).
- R2 is enabled and holds the bucket `fluent-objects`.
- The Google OAuth client is set on the Worker; it is in Testing until `/privacy` is live (decision 0028).
- No custom domain yet. Decision 0123 gives production `fluent.barolab.dev` and staging `staging.fluent.barolab.dev`,
  with the workers.dev addresses kept; the steps are under Own domain below. Change this line when they have been run.
- Staging (`fluent-staging`, decision 0063) runs like production, Google sign-in included (decision 0077): see
  Staging below.

## Cost ceiling (decision 0019)

On Workers Free the account cannot be charged: past the free limits the Worker stops until midnight UTC. Keep the
R2 bucket private. As a second line, Manage Account › Billing › Billable Usage › Create budget alert at US$ 1.

## First deployment

First [run Full](#testing-between-batches-and-before-release) on the exact main commit. This applies to setup on either site, including the first one.

```bash
cd ~/Documents/Fluent-app
npm install
npx wrangler login                                    # opens Cloudflare in the browser; approve access
npm run setup:cloudflare -- --owner you@example.com   # your address becomes the first administrator
```

`setup:cloudflare` creates the D1 database `fluent-core` and the R2 bucket `fluent-objects`, writes
`.fluent/wrangler.production.jsonc` (git-ignored), applies migrations, builds, deploys the Worker named
`fluent`, stores three generated secrets (`OTP_PEPPER`, `SESSION_PEPPER`, `PUBLISH_TOKEN`; a copy of the
publish token is kept in `.fluent/publish-token`), adds the owner as the first administrator and publishes the first release.

The address is `https://fluent.<your-subdomain>.workers.dev`, with the admin at `/admin`.

Without a sending domain, sign-in runs in admin-relay mode (decision 0008): request a code on the phone, then
read it in `/admin` > People.

The admin itself takes **Sign in with Google only** (decision 0022), so set up Google first
([google-sign-in.md](google-sign-in.md)). If Google sign-in ever fails, break glass from the Mac:
`npm run admin:break-glass` lets the admin take an email code for one hour (`-- --minutes 30` for less), shows a
"Break-glass sign-in" form on `/admin`, and prints the relayed code once you press Send code there.
`npm run admin:break-glass -- --close` ends the window early.

## Staging (decision 0063)

Staging is a second copy of Fluent where every release is deployed and checked before production: the Worker
`fluent-staging` at `https://fluent-staging.jfbaro.workers.dev` (and at `https://staging.fluent.barolab.dev` once the
domain below is added), with its own database, bucket and secrets. Set it up once, after production:

```bash
npm run setup:cloudflare -- --staging
```

It creates D1 `fluent-staging-core` and R2 `fluent-staging-objects`, writes `.fluent/wrangler.staging.jsonc`,
`.fluent/staging-deployment.json` and `.fluent/staging-publish-token`, deploys, invites the owner (production's) and
the test learner `site-check@example.com` and publishes a first release with every recording. Sign-ups are
open there, as in production (decision 0077). It runs in admin-relay mode with no human check.

Google sign-in on staging uses production's OAuth client, with staging's address added to it: Google Cloud ›
Clients › Fluent web › Authorized redirect URIs ›
`https://fluent-staging.jfbaro.workers.dev/api/v1/auth/google/callback` (done on 13 December 2026), then
`npm run setup:cloudflare -- --staging --google-json <downloaded client_secret JSON>`. If Google ever fails,
`npm run admin:break-glass -- --staging` opens staging's admin with an email code.

**Staging runs like production** ([0077](../decisions/0077-staging-runs-like-production.md)): the same Worker
settings, variables, cron, limits, secrets (by name) and admin switches. Only the names and ids, the address, each
site's own keys, the people and the test learner differ; sign-ups are open on both. A new setting (Google, Turnstile,
Ko-fi, a domain, email codes) goes to staging first, `npm run setup:cloudflare -- --staging` with its option, then
to production with the same option. Setup on staging makes production wait for the next staging deploy, and
production setup asks what a production deploy asks (main, green, passed on staging). Removing a setting goes the
other way, production first. Each site keeps its own sign-up controls and its own break glass. Every `deploy`
compares the two sites first: staging refuses while it lacks something production has and warns about anything else;
production refuses at any difference. `npm run check:parity` lists the differences on its own.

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

**Sign in with Google** (decision 0022) is free and needs no email: follow
[google-sign-in.md](google-sign-in.md) to create the OAuth client, then
`npm run setup:cloudflare -- --google-json <downloaded client_secret JSON>` and `npm run deploy`.
With it on, the sign-up switch under Overview applies to Google accounts even in admin-relay mode.

## Protection against abuse (decision 0014)

1. **Human check.** Cloudflare dashboard > Turnstile > Add widget: name `Fluent sign-in`, hostname your domain,
   widget mode Managed. Copy the site key and secret key, then
   `npm run setup:cloudflare -- --turnstile-site-key <site key> --turnstile-secret <secret key>`.
   The secret goes straight into a Worker secret and is never written to disk.
2. **Edge rule.** Security > WAF > Rate limiting rules > Create rule (the Free plan includes one, counted by IP
   over 10 seconds with a 10-second block): when URI Path starts with `/api/v1/auth/`, more than 10 requests
   in 10 seconds from one IP, Block. A person signing in makes three or four such requests; a script making
   more is turned away before it reaches the Worker.
3. **Owner alert.** Where codes are emailed, the owner gets one email the day the daily cap is reached, sent through
   Resend like the codes. The owner address comes from `--owner`.
4. Everything else (in-memory limits, limits in D1, the daily cap) is on as soon as the Worker is deployed.
   Watch it under `/admin` > Overview > Sign-in protection.

## Testing between batches and before release

See the [journey inventory, gaps and Safari exceptions](test-coverage.md) and decisions [0198](../decisions/0198-light-and-full.md), [0206](../decisions/0206-full-command.md) and [0207](../decisions/0207-full-before-publish.md). These checks do not deploy.

| When | Command | GitHub Actions | Allow for planning |
| --- | --- | --- | --- |
| Between batches | `npm run test:light` | Light → Run workflow | About 5 to 10 minutes in parallel |
| Before either site changes | `npm run test:full` | CI → Run workflow on main | About 30 to 60 minutes plus queue time |

These are estimates. The first complete run will give us timings. A Mac runs the browsers in sequence. After `npm ci`, install them once with `npx playwright install chromium webkit`. Light runs locally or on GitHub. It checks the 25 smoke journeys and a backup file restored on a second phone in each browser. It covers first open, sign-in, Study, Listen, Library, Progress, Settings, offline use, Admin and one new release. Light cannot authorise publication.

Full starts the manual CI workflow on GitHub and follows the returned run ID. Use a clean checkout at the current tip of main. If the CLI cannot return the URL or stops watching, open Actions and check the run and commit before starting another. The final **Full release summary** must be green on the first attempt. Full includes these checks.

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

The **Staging security** job runs only in manual Full on main in this repository
([0246](../decisions/0246-staging-response-checks.md)). It checks the generation
currently on staging. The candidate still runs locally in the other jobs.
Neither check publishes anything. Never run security tests against production.

Use a separate [GitHub environment](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/deploy-to-environment)
named `staging-security`. Restrict it to main before adding secrets. Keep all
three in that environment only. Do not use a Worker binding, a production
account, the owner's session, a Google credential or a publish token.

- `SCAN_HEADER_SECRET` is a dedicated random marker in printable ASCII without spaces.
  All five requests carry it as `x-fluent-scan`. Without it Full records
  **Skipped** in both summaries. No request, tool download or report follows.
- `STAGING_LEARNER_SESSION` and `STAGING_ADMIN_SESSION` are the session values
  for two dedicated staging test accounts. Use only the value of each
  `__Host-fluent_session` cookie. The administrator must sign in with Google.
  Treat these as account access. Revoke both sessions after use, then rotate
  the values before the next check. Never paste them into logs or issues.

**Cloudflare WAF skip rule.** Leave it disabled. A
[Skip action](https://developers.cloudflare.com/waf/custom-rules/skip/) can remove
protections from matching traffic. The marker identifies test traffic only.
Keep rate limits, authentication and managed protections in place on both
sites. If a read is challenged, review the staging security event and HTTP
status. A challenge stops the check. Never switch to another host.

The capture step checks `/api/v1/me` for both roles, the learner page, the
Admin page and Admin Overview. GET only, no redirects. With the marker set,
missing sessions, the wrong role, a changed generation or an incomplete
response fail Full. The job passes only selected response headers to
[ZAP's offline import](https://www.zaproxy.org/docs/desktop/addons/import-export/automation/).
The [passive checks](https://www.zaproxy.org/docs/desktop/addons/passive-scanner/job-pscanwait/)
must recognise a separate sample missing its content security policy.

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
by number. High or Critical stops Full. Missing results or a tool failure
also stop Full. Keep raw traffic, cookies, response bodies and logs out of
artifacts. The checks cover headers only. See [the candidate tests](test-coverage.md#account-security)
for access controls and failed writes.

### When a check fails

Open the first failed case in its report. Keep its test name, commit, platform, trace and first error. Record the cause or label it unknown. Reproduce the failure in the smallest local case, fix it in a pull request and start a new complete Full run after merging. A retry of failed jobs, a partial run or green fragments from different runs cannot qualify. A new main commit needs its own Full. See R54 for a stalled generation 4 setup, R215 for stale update evidence and R220 for a variable card.

## Routine release

A release goes to staging first, then to production ([0063](../decisions/0063-staging-before-production.md)). Use the Mac checkout with the recordings. If the exact commit already has a successful Full, use that run. The direct `publish:release` command accepts a local Worker only.

```bash
git switch main && git pull --ff-only
npm ci
npm run test:full                                 # once per release commit, wait for success
npm run deploy -- --staging --note "what changed"   # staging: deploy, then the outside check
# recommended: open https://staging.fluent.barolab.dev on the iPhone, sign in with Google, study, go offline
```

Then press **Publish to production** in staging's admin, under Releases
([0081](../decisions/0081-publish-to-production-from-staging.md)), or run `npm run deploy -- --note "what changed"`
on the Mac at the commit staging passed. Both do the same.

Each `deploy` first compares staging with production ([0077](../decisions/0077-staging-runs-like-production.md)):
staging refuses while it lacks something production has, production at any difference. Then it builds, applies new
migrations and deploys the Worker. Staging publishes the learner release built on the Mac (objects first, HTML
pointer last), verifies the live generation and runs `tools/release/check-site.mjs` against the site. That check
also signs the test learner in (after forgetting what it saved to its account at earlier deploys), studies a card,
saves that answer through Settings › Account and studies again with no network ([0143](../decisions/0143-the-deploy-check-starts-its-test-learner-afresh-and-proves-the-save.md));
a pass is recorded on staging with
its commit, release and any difference from production. Production does not build its own release: it copies the one
staging serves, byte for byte, only the files it lacks, then runs the same outside check signed out and tells staging
what it now serves. A Mac and a Linux build of one commit differ, so this is the only way production gets what was
tested. Phones adopt a release at their next launch.

Production refuses, before building, and says why, unless:

- this checkout is a commit on `main` as GitHub has it, with no uncommitted change. It need not be main's newest
  commit, so merging can go on during a release;
- every check on that commit is green and a single [Full run](#testing-between-batches-and-before-release) passed on it, including all eight journey parts and all required jobs.
- the update rehearsal passed on that commit from every production generation in `tools/release/upgrade-bases.json`,
  in Chrome and Safari, and production's live generation is one of them
  ([0108](../decisions/0108-every-release-is-rehearsed-on-old-phones.md), below);
- staging passed its check on the same commit, and still serves the release that passed.

`deploy` reads the checks from GitHub with `gh`'s token when `gh` is signed in, or without one (60 requests an
hour). The outside check needs Playwright's Chromium on the Mac (`npx playwright install chromium`, once).

### The update rehearsal (decision 0108)

A phone on each production release that phones may still run takes the commit: opened offline right after the
release, the download cut off halfway, the new release under the old service worker, then the new worker, history
kept, offline again. From the release production serves now it also republishes that release and this one, and puts
the previous `/sw.js` back as a Worker rollback would. The manual CI workflow runs this for every listed generation in both browsers.

- After every production deploy, add a line to `tools/release/upgrade-bases.json` with the generation the deploy
  printed and the commit, in a pull request. The next production deploy refuses until it is merged and the
  rehearsal has run on the commit to deploy. A Republish in production's admin makes a new generation too: add it
  with the commit of the release it republished.
- For release evidence start a fresh Full on main. A local rehearsal helps diagnose one base.
- For local diagnosis in a fresh clone without `worker/.wrangler`, run
  `node tools/release/rehearse-upgrade.mjs --from <commit of a base> --project chrome`.

### Publish to production from staging (decision 0081)

Staging's admin › Releases › Publish to production lists five checks and enables the button once all say yes. It
asks first, then starts the GitHub workflow **Publish to production** (`.github/workflows/promote.yml`) with the
commit staging passed. The workflow runs `npm run deploy` for production on GitHub, with the same gate, and takes
about 15 minutes. The panel follows it and links to the run: `gh run list --workflow promote.yml --limit 3`.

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
Setup creates the GitHub environment `production` (only `main` may use it), stores the Cloudflare token, the account id and
the site files there, and gives staging the GitHub token as the secret `GITHUB_PROMOTE_TOKEN`.

GitHub keeps a copy of the site files (`.fluent/` configuration, deployment records and publish tokens). `deploy`,
`setup:cloudflare` and `setup:promote` send the new copy whenever they may have changed them. If a run says GitHub
holds older site files, run `npm run setup:promote -- --share` and press again. To replace a token, run
`npm run setup:promote` again. To turn the button off, `npx wrangler secret delete GITHUB_PROMOTE_TOKEN --config
.fluent/wrangler.staging.jsonc`.

Recorded audio is not in git: a staging `deploy` uploads every clip the audio manifests name from `audio/app/` (or
`$FLUENT_AUDIO_DIR/app`), only those R2 does not have yet, and stops if one is missing
([listen-recordings](../audio/listen-recordings.md)). Deploy staging from the machine that holds the clips.
Production copies the clips it lacks from staging's bucket.

The first `deploy` after study reminders arrived ([0024](../decisions/0024-home-screen-and-reminders.md)) also
creates the Web Push keys once (secret `VAPID_PRIVATE_KEY`, public key in `.fluent/deployment.json`) and adds the
10-minute cron trigger. Both are free on the Workers Free plan. Never create new keys after learners have turned
reminders on: their phones would stop receiving them until they choose a frequency again.

## Rollback

After the first release with [0220](../decisions/0220-upgrade-personal-expressions.md), use a learner
build that can open both account database versions. A page that requests version 1 cannot read a
converted `mine` library. If no compatible generation is available to republish, carry the reader
forward in a fixed release. Never reset a library to make an older page open.

`/admin` > Releases > Republish on a known-good generation. It becomes a new, higher generation with the old
content; installed apps never move backwards and adopt it at their next launch. Worker code rollback only within the same storage generation (see [0234](#learner-stores-0234)):
`npx wrangler rollback --config .fluent/wrangler.production.jsonc` (it also puts the previous `/sw.js` back). A
rollback skips staging: it goes back to something production already ran. The update rehearsal proves both ways back
for every release before production takes it.

The way out of a bad release ([0109](../decisions/0109-the-way-out-of-a-bad-release.md)): a learner app that does not
start rolls back by itself after two launches; one that starts but is wrong is undone with Republish; a bad service
worker is replaced by deploying a fixed `/sw.js`, which the browser installs on its own at the next launch, even if
the page's code cannot run. None of these ever deletes what a learner has on the phone. Never send
`Clear-Site-Data`, never unregister the service worker from the server, and never redirect `/` or `/sw.js`.

Never empty or recreate the `publications` table, on either site. A phone ignores a generation lower than the highest
it has seen (a stale answer must never take it back), so a table that started again at 1 would be ignored by every
installed app until it passed the old number (decision 0106). If the database ever has to be rebuilt, publish the
first release above the last generation the site served.

## A phone that seems stuck on an old version

Settings › About Fluent › Check for updates says why (decision 0106): a new version on its way, one that waits for a
sign-in (Sign in again, also offered on All done), or a phone that is full. Ready versions open at the next launch,
or on the study card after five minutes away (decision 0055). A learner who saw "Fluent is up to date" on a phone
whose page shows an older version than the admin's Releases is the case to report.

## Email codes through Resend (decision 0107)

Codes are relayed by an administrator until a domain is verified in Resend. Resend's own test address
(`onboarding@resend.dev`) delivers only to the Resend account's inbox, so learners need a domain of yours.

1. Buy a domain in Cloudflare Registrar (Domain Registration > Register Domains), about US$ 10 a year for a `.com`.
   It lands in the same account, with its DNS at Cloudflare. The domain sends the email; the app can have its own address
   on it too (Own domain, below).
2. In Resend, Domains > Add domain: a subdomain kept for Fluent, such as `fluent.yourdomain.dev` (Resend advises a
   subdomain, so Fluent's sending reputation stays apart from your own mail). Choose Sign in to Cloudflare to add the
   DNS records for you, or add them by hand (DKIM as DNS only), then Verify. It usually takes minutes.
3. In Resend, API Keys > Create API key: name `Fluent`, permission Sending access, domain the one from step 2. Copy it
   and, without pasting it anywhere else, save it on the Mac:
   `mkdir -p ~/.config/fluent && pbpaste > ~/.config/fluent/resend-key && chmod 600 ~/.config/fluent/resend-key`.
4. Check the domain and key with a real email to yourself:
   `npm run email:test -- --to you@example.com --sender auth@fluent.yourdomain.dev --language pt-BR`.
5. Staging first: `npm run setup:cloudflare -- --staging --sender auth@fluent.yourdomain.dev`, then
   `npm run deploy -- --staging --note "Email codes"`, and sign in on staging with an email code.
6. Production, the same way (it asks what a production deploy asks):
   `npm run setup:cloudflare -- --sender auth@fluent.yourdomain.dev`.
7. In `/admin` > Overview on each site, set the daily cap on codes to new addresses well under 100, Resend's free
   daily quota for both sites together (codes to existing accounts count too). 50 leaves room for them.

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

Installed apps belong to the address they were installed from: their study history, service worker, sign-in cookie and
reminders live there. So a domain is **added** to each Worker, and the workers.dev address stays on, serving the same
app, for as long as any phone uses it. Never turn `workers.dev` off and never redirect it, or every phone installed
from it stays on its last release for good (its service worker refuses a redirected page and `/sw.js`). Setup always
writes `"workers_dev": true`, and `npm run deploy` refuses a configuration that does not.

The moved release (0225) offers the matching public address after the first screen.
At the staging release step, open an old install online and offline. Check Save now,
a file backup, sign-in at the new address and the restored history. Keep the old
install and both callbacks until verified. The `install.oldAddress` count covers
only shared displays. To withdraw the offer, publish a new generation without
the marker, keeping all data readers. Never remove a domain in use.

Production is `https://fluent.barolab.dev`, staging `https://staging.fluent.barolab.dev`. Both are Cloudflare Custom
Domains, free, with a certificate Cloudflare issues for the name (staging's two-level name included). Do staging first.

**Before.** The domain is in this Cloudflare account. In DNS > Records, the names `fluent` and `staging.fluent` must
have no record of their own (Cloudflare refuses a Custom Domain on a name that has a CNAME). The email sender's
records live under other names (`send.fluent`, `resend._domainkey.fluent`, `_dmarc.fluent`) and are not touched.

**Steps, on the Mac** (change merged, `git pull --ff-only`, `npm ci`):

```bash
npm run setup:cloudflare -- --staging --domain staging.fluent.barolab.dev
```

It adds the Custom Domain, then waits until `https://staging.fluent.barolab.dev` serves Fluent (DNS and the
certificate can take a few minutes; if it gives up, nothing was published and workers.dev is untouched: run the same
command again. If it says `ENOTFOUND` while the name already resolves elsewhere, the Mac cached "no such name": it
clears in about half an hour, or at once with `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`), publishes, and runs the outside check against the new address. It also sets `PUBLIC_ORIGIN`, the
address link previews and the app's shared links name.

1. Google Cloud > Clients > the OAuth client > Authorized redirect URIs: add
   `https://staging.fluent.barolab.dev/api/v1/auth/google/callback` and
   `https://fluent.barolab.dev/api/v1/auth/google/callback`. Keep the workers.dev ones: a sign-in begun there returns
   there. Under Branding, the application home page and privacy policy can now be `https://fluent.barolab.dev/` and
   `https://fluent.barolab.dev/privacy`, with `barolab.dev` under Authorized domains.
2. `npm run deploy -- --staging --note "Own domain"`: setup on staging cleared its pass, so staging passes again.
   Open `https://staging.fluent.barolab.dev/admin/`, sign in with Google, and study a card on a phone.
3. `npm run setup:cloudflare -- --domain fluent.barolab.dev` (it asks what a production deploy asks: main, green, passed
   on staging) and `npm run check:parity` (no differences).
4. If the human check (Turnstile) is on: Cloudflare dashboard > Turnstile > the widget > Hostnames: add both new names.
   If the outside check or a publish is challenged or blocked, look under Security > Bots and Security > WAF for a rule
   that treats `/api/v1/publish/` or the check's browser as automated, and skip it for those paths.
5. Ko-fi, when its webhook is turned on: the webhook address is `https://fluent.barolab.dev/api/v1/webhooks/ko-fi`.
6. Update the addresses in this guide and in `docs/operations/google-sign-in.md`, and the Staging address in `README.md`.

**Cloudflare's analytics beacon.** A name on the `barolab.dev` zone goes through Cloudflare's proxy, and when Web
Analytics' automatic setup is on for that zone, Cloudflare adds its beacon (`static.cloudflareinsights.com/beacon.min.js`)
to every page at the edge. workers.dev does not get it. Fluent's Content Security Policy keeps that script out, on
purpose, so Chrome logs a refusal, and the outside check would have counted it as a script error. It now skips that one
refusal (the beacon script and nothing else) and prints a line saying so; any other script error, other refused script or
other policy refusal still fails it. The lasting fix is in the dashboard: Web Analytics > the site > Manage site >
Automatic setup > Disable. Do not widen the policy to let the beacon in: Fluent counts usage itself, with no tracker
(decision 0011). See the amendment at the end of [0123](../decisions/0123-fluent-has-its-own-address-and-the-old-one-stays.md).

**Learners already installed** stay where they are and keep updating. Friends who open a shared link, and anyone who
shares from any copy, get the new address. To move a learner: Account and backup > Save backup; open the new address;
sign in with the same account; Add to Home Screen; Restore. Reminders are per copy: turn them off in the old one. When
the progress backup on the server ships (decision 0114), signing in at the new address brings the progress back.

**Undo.** Delete the `routes` entry and the `PUBLIC_ORIGIN` variable from `.fluent/wrangler.<site>.jsonc` and the
`domain` from the site's deployment record, then deploy: the Worker is on workers.dev alone, and no phone notices.
Remove the two DNS records and certificates in the dashboard if they are not wanted.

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

Admin › Usage shows the last 7, 30 or 90 days; Export JSON downloads the raw daily summaries. Phones upload
about once a day, so a new install shows up after its first launch with a connection (decision 0011). Coming back
and Who stopped cover all time (decision 0066). Release bars group installations by displayed generation (0230).

### Admin totals on both sites

[0237](../decisions/0237-admin-analytics.md) adds migration 0014 after 0013.
It builds the first counts from existing rows. Check the current database
size and rehearse that migration on staging before moving traffic. For
large imports see [section 15.4](scale.md#154-admin-totals-step-b).
Keep the original usage, return and account tables for rollback.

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

Pull requests run quick checks, security and smoke journeys. Use [Light and Full](#testing-between-batches-and-before-release) for batches and releases. The full
list is in [architecture](../architecture/README.md#checks). Browser tests on your Mac need
`npx playwright install chromium webkit` once. `npm run test:browser` starts `npm run dev` itself (its output goes
to `build/dev-server.log`, where the tests read sign-in codes), or reuses one already running; then set
`WRANGLER_LOG` to that server's output. The recorded-audio tests run only when the release has recordings.

## What only a phone can prove

Install, offline relaunch and update on a real iPhone and Android phone; VoiceOver and TalkBack; the feel of
swipes, the edge swipe back and haptics; storage persistence. These are open in decision 0010. Once learners use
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

For rollback republish compatible learner assets and retain the Worker with its learner
store. Do not roll back across the binding change. D1 only holds the pre-move copy.
If recovery is needed, first stop writes for that account, preserve its current store
and reconcile later batches before reopening it. Never restore D1 over newer saves.
Delete an account by blocking it first, then removing its D1 account row. The next
cron retires the private store and retries while the removal remains queued.

Keep the same `SESSION_PEPPER` on each site across the change. Existing token-only
cookies find their account in D1 and switch at the next hourly renewal (0235).
Revoke through the running Worker. Changing D1 sessions alone leaves routed
sessions active. Keep the binding and session reader in any rollback.

Apply 0013 before switching traffic to the Worker that reads daily totals.
Keep the existing ten-minute trigger on both sites. After 06:00 UTC check
[Health](health.md) for completion. A rollback must still read the totals.

## Immutable files (0238)

Setup and deploy enable Workers Cache on both sites. Check a hashed script
twice on staging for a hit. Run check:headers against staging. Also verify
that two signed-in accounts never share an API response and a new generation
still reaches an old installation. Keep HTML private and both service worker
scripts uncached. Restore the previous setting on both sites if needed.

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
