# Worker routes

The Worker counts actual bytes before parsing request bodies, including chunked uploads.
JSON defaults to 16 KiB. Reminder subscriptions, alert devices and issue attempts use 4 KiB, usage statistics 256 KiB, the missing-object
list 200,000 bytes and payment forms 64 KiB. An oversized body returns 413. Invalid JSON or invalid UTF-8 in JSON returns 400.

[The router](../../worker/src/index.ts) shares a site with both apps. The learner service worker
leaves Admin, API and privacy navigations to the network. Static files and API responses
have distinct [cache rules](cache-offline-release-spec.md).

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET, HEAD | `/`, extensionless learner routes | Public | Current publication HTML. Preview tags follow a supported `?lang=` or `Accept-Language`, then English ([0211](../decisions/0211-share-fluent.md)). |
| GET, HEAD | `/sw.js` | Public | Stable learner service worker |
| GET, HEAD | `/assets/*` | Public | Immutable code, styles, icons, install manifest |
| GET, HEAD | `/content/*`, `/releases/*` | Public | Immutable catalog text and release manifests, so a phone whose session ended still updates (decision 0113) |
| GET, HEAD | `/audio/*` | Session or session-bound five-minute pass (0239) | Immutable clips and library packs (single byte ranges, 0351). Only marked Full library requests may pause for an hour (0241). |
| GET, HEAD | `/privacy` | Public | Standalone privacy policy, one file per language from Static Assets (0584) |
| GET, HEAD | `/robots.txt` and other static files | Public | Worker Static Assets, including install and preview files |
| GET | `/admin` | Public | 308 to `/admin/` |
| GET | `/admin/alerts.js` | Public | Notification worker scoped to Admin. No fetch handler or offline Admin. |
| GET | `/admin/*` | Public shell | Admin PWA; every admin API call requires the admin role |
| GET | `/api/v1/auth/options` | Public | Sign-up mode, optional high-load flag, human check, Google availability, temporary Admin code access and whether this address can ask for passkeys |
| POST | `/api/v1/auth/google/start` | Public, rate limited | Begin a sign-in with `handoff`, optional `returnTo` and invitation. Return the sign-in URL. |
| GET | `/api/v1/auth/google/callback` | Google return with state | Verify the provider result, record the outcome and return to the app. No session issued here. |
| POST | `/api/v1/auth/google/collect` | Original handoff, rate limited | 202 while pending. Collect the session once after success. |
| GET | `/api/v1/auth/google/dev-account` | Local stand-in only | Account chooser for tests in dev-log mode without a Google client |
| POST | `/api/v1/auth/invitation` | Public, rate limited | Status of a twelve-digit code. Email request and Google start take optional `invitation` digits. |
| GET, POST, DELETE | `/api/v1/invitations` | Member | List own invitations by cursor, create one or cancel by appending its ID |
| GET, POST, PATCH, DELETE | `/api/v1/admin/invitations` | Admin | List or create the sender's invitations. Append the ID to end one or raise a group’s seat count by one, up to 50. PATCH requires the new total. |
| GET | `/api/v1/admin/users/:id/invitations` | Admin | Counts and links between accounts |
| POST | `/api/v1/auth/request` | Public, human check, rate limited | Send a sign-in code: `{ email, humanCheck, language, invitation? }`, the email written in `language` (else Accept-Language, else English); `{ accepted: true }` and optional `highLoad` and `waitSeconds` after admission; sets the browser key cookie |
| POST | `/api/v1/auth/verify` | Public, 5 attempts per code, rate limited | Exchange the code for a session cookie; creates the account on its first code. A paced newcomer can retry the same code after a minute (0243) |
| POST | `/api/v1/auth/passkey/options` | Public, 60 per network and hour | A question any of the site's passkeys can sign, good once and for five minutes. Names no account. 404 at an address without passkeys (0534) |
| POST | `/api/v1/auth/passkey` | Public, a question asked by this site | Exchange the signed answer for a session cookie of the key's own account. Never creates one |
| GET, POST, DELETE | `/api/v1/passkeys` | Session, own account only | List the account's keys and whether the sign-in is recent. POST `/options` then POST make one; append its ID to remove one and end the other sessions it opened. Changes need a sign-in from the last ten minutes (`CONFIRM_ACCOUNT`) and allow 30 per hour |
| POST | `/api/v1/auth/admin-passkey/options` | Public, 60 per network and hour | As above, for a key made for Admin (0535) |
| POST | `/api/v1/auth/admin-passkey` | Public, a question asked by this site | Exchange the signed answer of an Admin key for a session, while its account is an administrator |
| GET, POST, DELETE | `/api/v1/admin/passkeys` | Admin | The administrator's own keys to Admin, as `/api/v1/passkeys` for the learner app. The first is made after Google (`CONFIRM_WITH_GOOGLE`), and none in the emergency window. Both changes go to the audit (0535) |
| POST | `/api/v1/auth/logout`, `/api/v1/auth/logout-all` | Session | End this or every session |
| GET | `/api/v1/me` | Session | Account, invitation summary and Admin access when applicable. Refreshes the 180-day cookie. |
| GET | `/api/v1/push-key` | Public | Public VAPID key, or 404 when reminders are unavailable |
| PUT, DELETE | `/api/v1/push-subscriptions` | Session | Set or remove the reminder subscription for this endpoint |
| POST | `/api/v1/submissions` | Session | Share an expression with the editor (idempotent by client ID) |
| GET | `/api/v1/submissions/mine` | Session | Status of shared expressions |
| POST | `/api/v1/submissions/:clientId/withdraw` | Session | Withdraw a shared expression |
| POST | `/api/v1/issue-attempts` | Same origin, session for details | One retry key per tap, anonymous when sharing is off (0150) |
| POST | `/api/v1/issue-reports` | Session | A private message, a retry key and the current account id; optionally one JPEG screenshot (base64, at most 400,000 characters) and the app and device when usage sharing is on. Up to 1,600 characters and five reports per 24 hours (0462, 0523) |
| POST | `/api/v1/fault-reports` | Session, own account, 30 per day | Up to 5 fault reports (cleaned message, own-script places, last 20 counters), 32 KiB; nothing kept when the owner switched fault details off (0481) |
| GET | `/api/v1/health` | Public, rate limited | Database probe. Only `{ok:true}` on success. |
| POST | `/api/v1/publish/check` | Publisher token | Outside release check result, a boolean. Never grants a staging pass. |
| POST, PUT, DELETE | `/api/v1/admin/alerts` | Owner, by Google or passkey | Check, register or remove the supplied push endpoint. Never list devices. |
| GET | `/api/v1/admin/health` | Admin | Release health from one group a day (0400), private messages, separate issue attempts, cleanup status and owner alerts |
| GET | `/api/v1/admin/issue-reports` | Admin | The kept private reports, newest first, 50 a page. `before` takes the `next` of the page before (0491). |
| GET | `/api/v1/admin/issue-reports/:id/picture` | Admin | A report's screenshot as a plain JPEG (`nosniff`, no store), kept 60 days (0523) |
| GET | `/api/v1/admin/source-maps/:script` | Admin | The private source map of one learner script from R2 `maps/`, one read, kept by the browser (0484). No learner route serves `maps/`. |
| POST | `/api/v1/progress/sync` | Session, own account only | Batches and format 2 checkpoint pages. The 280,000 byte limit also covers a checkpoint proposal. `erased` names the latest request to start as new that the phone applied. After another one the answer is `erased` and nothing is kept (0402). |
| POST | `/api/v1/publish/reset-check-account` | Staging host and publish token | Clear only the designated staging test learner’s progress (0234). |
| POST | `/api/v1/usage` | Session, 48 per day | Up to 14 daily summaries per request, up to 30 UTC days back, kept in the account's own store (0570). Returns accepted revisions and the diagnostics switch. |
| POST | `/api/v1/webhooks/ko-fi` | Ko-fi verification token | Record a Ko-fi payment once per `message_id` (decision 0013) |
| GET | `/api/v1/admin/overview` | Admin | Verified account and submission counts, publication and delivery mode (0237) |
| GET | `/api/v1/admin/security` | Admin | Sign-up mode, invitation rules, waiting invitations, daily cap, account pace, High load mode, today's use and 14 days of sign-in events |
| PATCH | `/api/v1/admin/settings` | Admin | Update `signUp` (open, paused or invitations), `dailyCap`, `invitationRules`, `signUpPace`, `highLoad` or `diagnostics` |
| GET, POST, PATCH | `/api/v1/admin/users[/:id]` | Admin | People, invitations, roles, `status: 'blocked' \| 'active'`. GET takes `filter=all\|new\|blocked`, `q` (part of an address) and `before`, and answers up to 50 accounts, newest first, with `next` and `total` (0401). A search answers addresses that begin with `q` first, and a page can be short or empty while `next` says where to go on (0573) |
| GET | `/api/v1/admin/users/:id/activity` | Admin | One person's last 7 days: each phone's day as counts and their fault reports, newest first, at most 60 (0482) |
| POST | `/api/v1/admin/users/:id/start-as-new` | Admin, staging and local only | Erase the account's saved progress and record a request that each of its phones applies once. 404 in production (0402). |
| GET | `/api/v1/admin/sign-in-codes` | Admin | Live codes in admin-relay mode only. Other modes return an empty list. |
| GET, POST | `/api/v1/admin/submissions[/:id/resolve]` | Admin | Review shared expressions. GET takes `status` and `before`: 50 at a time, waiting ones oldest first, the others newest first (0401) |
| GET, POST | `/api/v1/admin/publications[/:gen/republish]` | Admin | History and rollback |
| GET | `/api/v1/admin/usage?days=7\|30\|90` | Admin | Verified totals, Coming back, stopped list and learner details for lists up to 100 (0237) |
| GET | `/api/v1/admin/usage/learners?days=30&before=` | Admin | 100 learners, the most recent report first, with `next`; same periods as Usage, at most 30 days of named activity (0401) |
| GET | `/api/v1/admin/usage/export?days=7\|30\|90[&after=]` | Admin | Raw daily summaries, capped at 30 days, in pages of 50 people, each with all their days (0570); pass `next` as `after` until it is null. The admin joins the pages into one file (0400) |
| GET | `/api/v1/admin/support` | Admin | Ko-fi totals and latest supporters |
| GET | `/api/v1/admin/audit?before=` | Admin | 100 administrative events at a time, newest first, with `next` (0401) |
| GET | `/api/v1/admin/fault-reports?kind=&name=&where=` | Admin | The newest 20 reports of one fault over the last 7 days, with the account (0481) |
| POST | `/api/v1/admin/cleanup` | Admin | Clean up now: up to 5 slices of the daily cleanup at once, recorded in the audit (0481) |
| GET, POST | `/api/v1/admin/promotion` | Admin, staging only | Publish to production (decisions 0081, 0261): what staging serves, its pass, the checks and the last run; POST `{ commit }` asks GitHub to run the publish for that commit and its release once every check says yes. The owner approves the run on GitHub |
| POST | `/api/v1/publish/missing` | Publish token | Which objects are not stored yet |
| PUT | `/api/v1/publish/objects/<key>` | Publish token | Store one immutable object (digest checked, never overwritten) |
| POST | `/api/v1/publish/commit` | Publish token | Verify a release and make it the next generation |
| GET | `/api/v1/publish/objects/<key>` | Publish token | Read one stored object with its digest in `X-Content-SHA256` (production copies staging's release) |
| GET | `/api/v1/publish/status` | Publish token | Current generation, its manifest, HTML key and note |
| GET, POST | `/api/v1/publish/records/<kind>` | Publish token | Read or keep (`{ value }`) staging's `staging-pass`, `production-release` or `site-files` record |

Cookie-authenticated writes require the site's own `Origin`. The publisher uses a bearer
token. Ko-fi authenticates the webhook independently. Account APIs use private, no-store
responses. The Worker and learner service worker share [document headers](../../packages/shared/src/security.ts).

## Admission and limits

- `invite` means relay access for existing addresses. `invitations` means a member or
  Admin invitation can admit a newcomer. Google follows the chosen sign-up mode even
  in relay mode. See [invitations](invitations.md).
- A code request can return an ordinary acceptance even when no message will go out.
  Configured Turnstile rejects failed checks. If verification is unavailable only
  existing accounts can proceed. A repeated pending email keeps its queue position.
- An emailed code works for ten minutes from provider acceptance. Relay codes start
  immediately. A guess spends an attempt against each live challenge, up to five per
  code. A successful verification closes both. `SIGN_UP_PACED` allows a retry after
  60 seconds while the current code remains valid. A refusal spends no invitation seat.
- A timed refusal includes both `Retry-After` and `retryAfter` in seconds. Distinguish
  429 limits, 503 service or quota delays, 401 ended sessions or invalid or expired
  codes, and 403 admission or origin failures. A 409 account mismatch must never
  redirect a queued save to a different account.
- [Progress sync](../../packages/shared/src/progress-sync.ts) accepts up to four batches
  of 400 changes and 64,000 bytes each within the overall request limit. The private
  store allows 400 requests carrying batches per 24-hour window. A checkpoint proposal
  uses format 2 and cannot include new batches.

## Sign-in and blocking

Email, Google and passkeys all use `issueSession`. A cookie names its account and carries a random
token and a signature over both. Verify the signature before routing. Only the fingerprint
reaches the store. Old cookies find the account in D1 and get their signed route at renewal.
A save checks the session again after reading the upload. Every admin request checks the
current D1 role. Admin needs Google, a passkey made for it (0535) or a current emergency window, and refuses a session the
learner app's passkey opened (0534). Owner device registration needs the owner, by Google or that passkey. An administrator
made a learner loses the Admin keys and the sessions they opened. A block leaves the offline copy on each phone alone.
A valid recording pass can last five more minutes. Local sign-out clears both cookies.

```text
Proof of address -> account store -> activate eligible account in D1 -> issue session
Admin block      -> account store -> end sessions -> block in D1 and end old sessions
```
