# Worker routes

The Worker counts actual bytes before parsing request bodies, including chunked uploads.
JSON defaults to 16 KiB. Reminders use 4 KiB, usage statistics 256 KiB, the missing-object
list 200,000 bytes and payment forms 64 KiB. An oversized body returns 413. Invalid JSON
or invalid UTF-8 in JSON returns 400.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/`, any learner path | Public | Current publication HTML. Preview tags follow a supported `?lang=` or `Accept-Language`, then English ([0211](../decisions/0211-share-fluent.md)). |
| GET | `/sw.js` | Public | Stable learner service worker |
| GET | `/assets/*` | Public | Immutable code, styles, icons, install manifest |
| GET | `/content/*`, `/releases/*` | Public | Immutable catalog text and release manifests, so a phone whose session ended still updates (decision 0113) |
| GET | `/audio/*` | Session or session-bound five-minute pass (0239) | Immutable clips (single byte ranges). Only marked Full library requests may pause for an hour (0241). |
| GET | `/admin/*` | Public shell | Admin PWA; every admin API call requires the admin role |
| GET | `/api/v1/auth/options` | Public | Sign-up mode, the human check, Google availability and temporary Admin code access (0221) |
| POST | `/api/v1/auth/invitation` | Public, rate limited | Status of a twelve-digit code. Email request and Google start take optional `invitation` digits. |
| GET, POST, DELETE | `/api/v1/invitations` | Member | List own invitations by cursor, create one or cancel by appending its ID |
| GET, POST, PATCH, DELETE | `/api/v1/admin/invitations` | Admin | List or create the sender's invitations. Append the ID to end one or raise a group’s seat count by one, up to 50. PATCH requires the new total. |
| GET | `/api/v1/admin/users/:id/invitations` | Admin | Counts and links between accounts |
| POST | `/api/v1/auth/request` | Public, human check, rate limited | Send a sign-in code: `{ email, humanCheck, language }`, the email written in `language` (else Accept-Language, else English); `{ accepted: true }` and optional `highLoad` and `waitSeconds` after admission; sets the browser key cookie |
| POST | `/api/v1/auth/verify` | Public, 5 attempts per code, rate limited | Exchange the code for a session cookie; creates the account on its first code. A paced newcomer can retry the same code after a minute (0243) |
| POST | `/api/v1/auth/logout`, `/api/v1/auth/logout-all` | Session | End this or every session |
| GET | `/api/v1/me` | Session | Current account; renews the session cookie for 180 days (the learner asks once a day, decision 0106) |
| POST | `/api/v1/submissions` | Session | Share an expression with the editor (idempotent by client ID) |
| GET | `/api/v1/submissions/mine` | Session | Status of shared expressions |
| POST | `/api/v1/submissions/:clientId/withdraw` | Session | Withdraw a shared expression |
| POST | `/api/v1/issue-attempts` | Same origin, session for details | One retry key per tap, anonymous when sharing is off (0150) |
| GET | `/api/v1/health` | Public, rate limited | Database probe. Only `{ok:true}` on success. |
| POST | `/api/v1/publish/check` | Publisher token | Outside release check result, a boolean. Never grants a staging pass. |
| POST, PUT, DELETE | `/api/v1/admin/alerts` | Google owner | Check, register or remove the supplied push endpoint. Never list devices. |
| GET | `/api/v1/admin/health` | Admin | Release health, recent issue attempts the last completed cleanup and incident counts |
| POST | `/api/v1/progress/sync` | Session, own account only | Batches and format 2 checkpoint pages. The 280,000 byte limit also covers a checkpoint proposal. |
| POST | `/api/v1/publish/reset-check-account` | Staging host and publish token | Clear only the designated staging test learner’s progress (0234). |
| POST | `/api/v1/usage` | Session, 48 a day | Upload up to 30 days back in daily usage statistics for the signed-in account (decision 0011) |
| POST | `/api/v1/webhooks/ko-fi` | Ko-fi verification token | Record a Ko-fi payment once per `message_id` (decision 0013) |
| GET | `/api/v1/admin/overview` | Admin | Verified account and submission counts, publication and delivery mode (0237) |
| GET | `/api/v1/admin/security` | Admin | Sign-up mode, invitation rules, waiting invitations, daily cap, today's use and 14 days of sign-in events |
| PATCH | `/api/v1/admin/settings` | Admin | `{ signUp: 'open' \| 'paused' \| 'invitations', dailyCap, invitationRules }` |
| GET, POST, PATCH | `/api/v1/admin/users[/:id]` | Admin | People, invitations, roles, `status: 'blocked' \| 'active'` |
| GET | `/api/v1/admin/sign-in-codes` | Admin | Live codes in admin-relay mode |
| GET, POST | `/api/v1/admin/submissions[/:id/resolve]` | Admin | Review shared expressions |
| GET, POST | `/api/v1/admin/publications[/:gen/republish]` | Admin | History and rollback |
| GET | `/api/v1/admin/usage?days=7\|30\|90` | Admin | Verified totals, Coming back, stopped list and learner details for lists up to 100 (0237) |
| GET | `/api/v1/admin/usage/learners?days=30&offset=0` | Admin | Up to 100 learners by reviews, same periods as Usage, at most 30 days of named activity |
| GET | `/api/v1/admin/usage/export?days=7\|30\|90` | Admin | Raw daily summaries as a JSON download, capped at 30 days |
| GET | `/api/v1/admin/support` | Admin | Ko-fi totals and latest supporters |
| GET | `/api/v1/admin/audit` | Admin | Last 100 administrative events |
| GET, POST | `/api/v1/admin/promotion` | Admin, staging only | Publish to production (decision 0081): what staging serves, its pass, the checks and the last run; POST `{ commit }` asks GitHub to publish that commit once every check says yes |
| POST | `/api/v1/publish/missing` | Publish token | Which objects are not stored yet |
| PUT | `/api/v1/publish/objects/<key>` | Publish token | Store one immutable object (digest checked, never overwritten) |
| POST | `/api/v1/publish/commit` | Publish token | Verify a release and make it the next generation |
| GET | `/api/v1/publish/objects/<key>` | Publish token | Read one stored object with its digest in `X-Content-SHA256` (production copies staging's release) |
| GET | `/api/v1/publish/status` | Publish token | Current generation, its manifest, HTML key and note |
| GET, POST | `/api/v1/publish/records/<kind>` | Publish token | Read or keep (`{ value }`) staging's `staging-pass`, `production-release` or `site-files` record |

Cookie-authenticated writes must carry the Worker's own `Origin` (the Ko-fi webhook is authenticated by its token instead).
A refused request answers 429 with `Retry-After` and `retryAfter` (seconds) in the body. Sign-in errors are
`HUMAN_CHECK_FAILED` (403), `HUMAN_CHECK_UNAVAILABLE`, `EMAIL_UNAVAILABLE` and `EMAIL_QUOTA_REACHED` (503; Resend's
daily or monthly quota used up, decision 0107), `RATE_LIMITED` and
`BROWSER_LIMIT` (429; a third address from one browser within 15 minutes),
`INVALID_CODE` and `CODE_EXPIRED` (401); the learner app shows each in the interface language. Every response carries `nosniff`, a
`same-origin` referrer policy, `X-Frame-Options: DENY` and HSTS; HTML also carries the Content Security Policy.
The learner service worker adds the same headers to the HTML it serves offline.

## Sign-in and blocking

Email and Google both use `issueSession`. A cookie names its account and carries a random
token and a signature over both. Verify the signature before routing. Only the fingerprint
reaches the store. Old cookies find the account in D1 and get their signed route at renewal.
A save checks the session again after reading the upload. Every admin request checks the
current D1 role. A block leaves the offline copy on each phone alone.

```text
Proof of address -> account store -> activate eligible account in D1 -> issue session
Admin block      -> account store -> end sessions -> block in D1 and end old sessions
```
