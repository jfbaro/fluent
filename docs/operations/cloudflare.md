# Cloudflare account guide

Every Cloudflare setting Fluent depends on, with its value, the reason in plain words, what goes wrong without it and
who sets it. It exists so the owner can rebuild Fluent in another Cloudflare account, or check this one, without
remembering why anything is the way it is. [Deploy and operate](deploy.md) says what to run; this guide says what the
account must look like.

- **Read from the live account on 22 December 2026**, by reading only: the dashboard and Cloudflare's API as the signed-in
  owner, plus `curl` and a browser against both sites. Nothing here is copied from memory of how Cloudflare usually works.
- **No secrets, tokens, account or zone ids, or personal addresses.** The repository is public. Secrets appear by name only.
- **Plan: Free** for the account, the zone and Workers ([0026](../decisions/0026-free-tiers-only.md)). Fluent stays inside
  the free allowances and stops for the rest of the UTC day instead of sending a bill ([0019](../decisions/0019-cost-ceiling.md)).
  The owner confirmed on 22 December 2026 that it stays on the Free plan. [When to look again](#the-free-plan-and-when-to-look-again) says what would change that.
- **A Portuguese reading copy** is in [cloudflare.pt-BR.md](cloudflare.pt-BR.md). This English file wins if they differ.
- **Keep it true.** A change to a Cloudflare setting updates this guide in the same change ([0530](../decisions/0530-cloudflare-settings-are-written-down.md)).

## What lives where

| Piece | Name | Holds |
| --- | --- | --- |
| Zone (Free) | `barolab.dev` | Both hostnames, the TLS and caching settings, the two security rules, DNS, Email Routing |
| Hostnames | `fluent.barolab.dev`, `staging.fluent.barolab.dev` | One Worker each, attached as Workers custom domains |
| Workers | `fluent` (production), `fluent-staging` | The learner app, `/admin` and `/api/v1` ([0001](../decisions/0001-one-worker-at-one-address.md)) |
| D1 | `fluent-core`, `fluent-staging-core` | Accounts, sessions, releases, settings, Admin totals |
| R2 (private) | `fluent-objects`, `fluent-staging-objects` | Published files and recorded audio, content-addressed |
| Durable Objects | classes `LearnerStore` and `UsageTally`, one namespace each per Worker | One private store per learner ([0234](../decisions/0234-learner-store.md)), and one object that adds up their daily statistics for Admin ([0570](../decisions/0570-usage-in-the-learners-store.md)) |
| Analytics Engine | `fluent_admin`, `fluent_staging_admin` | Anonymous Admin counts ([0237](../decisions/0237-admin-analytics.md)) |
| Registrar | `barolab.dev` | The domain itself |

The account also holds other, unrelated Workers and D1 databases of the owner. Fluent never touches them, and a move of
Fluent must not take them along.

**Both sites share one zone.** A zone setting or a zone rule applies to staging and to production at once. Only a
[Configuration Rule](https://developers.cloudflare.com/rules/configuration-rules/) (or a Worker setting) can be limited to one
hostname. Staging cannot try a zone setting on its own, so a zone change is tested on staging and production together, and
needs a way back.

**Who sets it.** *Code* means `npm run setup:cloudflare` or `npm run deploy` writes it every time, so a new account gets it
without anyone remembering. *Hand* means a person sets it in the dashboard, and a new account needs it listed in
[a new account, step by step](#a-new-account-step-by-step).

## Domain and DNS

| Record | Type | Proxy | What it is for | Set by |
| --- | --- | --- | --- | --- |
| `fluent`, `staging.fluent` | AAAA `100::` | On | A placeholder address that Cloudflare creates for a Workers custom domain. Traffic goes to the Worker, not to that address. | Code (`--domain`) |
| `send.fluent`, `rsend.fluent` | CNAME to Resend's mail hosts | DNS only | Records Resend asked for to verify the sending domain and route bounces | Hand, from Resend |
| `resend._domainkey.fluent` | TXT | DNS only | The public DKIM key that proves mail from the sending domain is Resend's | Hand, from Resend |
| `barolab.dev` (three MX), SPF and `cf2024-1._domainkey` | MX, TXT | DNS only | Cloudflare Email Routing for the owner's own address at the domain | Created by Email Routing |
| `_dmarc` (at the root) | TXT | DNS only | DMARC policy `none`: receivers report, nothing is rejected. It is what large mailbox providers ask of senders. | Hand |

Why it matters: the names `fluent` and `staging.fluent` must have **no record of their own** before setup adds the custom
domain, or Cloudflare refuses it. The mail records live under other names and are not touched ([deploy.md](deploy.md#own-domain-0123)).
Without the sending records, sign-in codes do not reach inboxes. Without the proxy on the two Fluent names, nothing here
(HTTPS, rules, caching) would apply.

The zone is shared: it also holds records of other projects, which are not Fluent's and are not in this table. They are not
touched by anything here, but a move of the zone moves them too.

| Registrar setting | Value | Why |
| --- | --- | --- |
| Auto-renew | On, paid years ahead | A lapsed domain takes both sites and every installed copy with it ([0123](../decisions/0123-fluent-has-its-own-address-and-the-old-one-stays.md)) |
| Registrar lock | On | Stops a transfer nobody asked for |
| WHOIS privacy | On | Keeps the owner's contact details off the public record |
| DNSSEC | **On** since 22 Dec 2026, active by 23 Dec | See [DNSSEC](#dnssec) |

## HTTPS and TLS

| Setting | Value | Why, in plain words | Without it | Set by |
| --- | --- | --- | --- | --- |
| Certificates | Cloudflare-managed, one per site, plus the universal one for the zone | Browsers need a valid certificate for each address | The site would not open | Created when the custom domain is added |
| Encryption mode (`ssl`) | Full | There is no separate origin server: the Worker runs inside Cloudflare, so this value changes nothing | Nothing | Default |
| Always Use HTTPS | **On** (since 22 Dec 2026) | An address typed or followed as `http://` is sent to `https://` at once | Plain `http://` would open the page unencrypted until the browser learned better | Hand |
| Minimum TLS version | **1.2** (since 22 Dec 2026) | TLS 1.0 and 1.1 are broken and no phone Fluent supports needs them | An attacker on the network could force an old, weak connection | Hand |
| TLS 1.3 | On | Faster handshake and stronger encryption for every modern phone | Slower first connection | Default |
| HSTS | Sent by the Worker, one year (`strict-transport-security`). Cloudflare's own HSTS switch is off. | A browser that saw it once never tries plain `http://` again. The Worker sends it on every answer, so it cannot be forgotten in a new account. | Weaker protection after the first visit | Code |
| Encrypted Client Hello, post-quantum key exchange | On | Hides the site name from the network; protects today's traffic from future computers | A little less privacy | Default |
| Opportunistic Encryption, Automatic HTTPS Rewrites | On | Cloudflare defaults, harmless: Fluent has no `http://` links to rewrite | Nothing | Default |

## Speed

| Setting | Value | Why | Without it | Set by |
| --- | --- | --- | --- | --- |
| HTTP/3 | **On** | One connection carries many files, one lost packet does not stop the others, and it survives a phone changing from Wi-Fi to mobile data. The service worker already asks for files in parallel ([0073](../decisions/0073-getting-the-most-from-http3.md)). Cloudflare announces it with `alt-svc`. | Slower installs and downloads on weak networks | Default, kept on |
| HTTP/2 | On | The fallback for browsers that do not speak HTTP/3 | Slower on those browsers | Default |
| Compression | Automatic. Cloudflare chose `zstd` for a client that offered it, and Brotli or gzip otherwise. The Brotli switch is on. Compression Rules exist on the Free plan (10), but they only choose the algorithm, not how hard it compresses, and none is set. | Smaller files travel faster and cost less data | Every text file would travel at its full size | Default |
| Caching level, edge TTL | Standard, 2 hours | Cloudflare keeps files only when the Worker's own headers say it may. The Worker decides, not this setting ([0238](../decisions/0238-immutable-edge.md)). | Nothing | Default |
| Browser Cache TTL | 4 hours (Cloudflare's default) | Seen to leave the Worker's headers alone: `/` and `/sw.js` still arrive as `no-cache, max-age=0, must-revalidate`, so a new release is found at once | Nothing | Default |
| Workers Cache | On for both Workers (`cache.enabled`) | Shares immutable files, and the learner page per language, at the edge. A publication purges the page by tag ([0306](../decisions/0306-learner-page-at-the-edge.md)). | Every request goes to R2 and D1 again: slower and nearer the free limits | Code |

The learner page at the edge is on **staging only** until the next production release: production's `/` takes about 230 ms
from São Paulo, staging's about 25 ms.

## Security

| Setting | Value | Why | Without it | Set by |
| --- | --- | --- | --- | --- |
| DDoS protection (HTTP, network, TLS) | Always on, cannot be changed on Free | Absorbs floods before they reach the Worker, unmetered | A flood could spend the free day's requests | Cloudflare |
| Free Managed Ruleset | On | Blocks well-known attacks on common software | Less cover against scanners | Default |
| **Rate limiting rule** "Fluent sign-in: limit /api/v1/auth/ per IP (decision 0014)" | `starts_with(http.request.uri.path, "/api/v1/auth/")`, 20 requests per 10 seconds per IP, Block for 10 seconds. It uses the one rule the Free plan allows. Tested on staging: 20 passed, the next 40 got `429` (error 1015), and the site was back after 12 seconds. | The first layer of [0014](../decisions/0014-open-sign-up-and-abuse-protection.md): a script cannot hammer sign-in before the Worker's own limits run | Floods of sign-in requests would reach the Worker and spend requests | Hand |
| Custom rules | None (0 of 5). In particular **no WAF Skip rule** for `x-fluent-scan` | A Skip rule removes protection from matching traffic ([deploy.md](deploy.md#security-scope-and-cloudflare-waf)) | A Skip rule would be a hole | Hand (keep it empty) |
| Security level | Medium (default) | A balance: suspicious visitors may see a challenge | Too high would challenge real learners | Default |
| Browser Integrity Check | On | Refuses requests with obviously fake headers. A scanner with a `sqlmap` user agent got `403` error 1010. | More junk traffic | Default |
| **Bot Fight Mode**, AI bot blocking, AI Labyrinth | **Off, on purpose** | On the Free plan Bot Fight Mode cannot be skipped by a rule and may challenge the app's own background requests (progress sync, service worker fetches, the release checks). Not tried on staging. | Nothing is lost: the rate limit and the Worker's own limits cover sign-in | Hand (keep off) |
| Email obfuscation, Server-side excludes, Replace insecure JS libraries | On (defaults) | They rewrite HTML at the edge only when they find an email address, `<!--sse-->` tags or an old library. Fluent's pages have none, so they do nothing today. Not tested with a page that has one. | Nothing | Default |
| Notifications | **HTTP DDoS Attack Alert** by email, plus the default budget alert | Tells the owner by email when an attack starts or any charge appears. A budget alert only warns, it cannot stop spending. | The owner finds out from learners | Hand |
| Turnstile (human check) | **No widget exists**, so the check is off on both sites | [0014](../decisions/0014-open-sign-up-and-abuse-protection.md) plans it; it is free, and see [worth changing](#worth-changing-and-not-done) | New-address code requests rely on the other limits and the daily cap | Hand, then `setup:cloudflare` flags |
| DNSSEC | On since 22 Dec 2026, active by 23 Dec | See [DNSSEC](#dnssec) | A forged DNS answer could point the name elsewhere | Hand |

The Worker adds its own protection in front of all this: the `AUTH_LIMITER` (20 sign-in requests a minute per network) and
`REQUEST_LIMITER` (600 other requests a minute per network) bindings, the per-address, network and browser code limits and
the daily cap on new addresses ([0014](../decisions/0014-open-sign-up-and-abuse-protection.md)). Code writes the two
limiters the same way on both sites, so they cannot drift.

## Zone rules

| Rule | Does | Why |
| --- | --- | --- |
| Configuration Rule "Fluent - no Web Analytics (both sites)": hostname is `staging.fluent.barolab.dev` or `fluent.barolab.dev` | Disables Real User Monitoring | When Web Analytics' automatic setup is on for a zone, Cloudflare adds `static.cloudflareinsights.com/beacon.min.js` to every page. Fluent's Content Security Policy keeps that script out on purpose, so Chrome logs a refusal, and the outside check would count it. It is in [0456](../decisions/0456-staging-beacon.md), widened to both sites on 22 December 2026. |
| Rate limiting rule | See [Security](#security) | |

No Redirect, URL Rewrite, Origin, Header Transform, Cache, Compression or Page rules exist. Fluent sets its headers in the Worker.

## The Workers

| Setting | `fluent` (production) | `fluent-staging` | Why |
| --- | --- | --- | --- |
| Compatibility date | 2026-12-10 | 2026-12-10 | Fixes which Workers behaviour the code was written for. A new date can change behaviour, so it moves with a release. |
| Domain | `fluent.barolab.dev` | `staging.fluent.barolab.dev` | One address per site ([0500](../decisions/0500-each-site-has-one-address.md)) |
| `workers.dev` address | On until the next deploy turns it off | Off | Production gives it up at its next publish |
| Scheduled triggers | every 10 minutes | every 10 minutes and every minute | The minute tick sends study reminders ([0572](../decisions/0572-reminders-every-minute.md)) and rescues stuck mail ([0240](../decisions/0240-paced-mail.md)); the other is upkeep. Every deploy writes both, and production gets the minute with the release. |
| Logs | Workers Logs on, 10% of requests kept | same | Enough to find a failure, small enough for the free log allowance |
| Minify | On (`minify: true`) | On | The uploaded script is a third smaller, so Cloudflare reads and starts it sooner, at no cost. `setup:cloudflare` and every deploy write it, so a site file that missed it gets it at its next deploy ([0531](../decisions/0531-the-worker-is-minified.md)). Wrangler uploads a source map with it; that a stack in Workers Logs then reads in the original names has not been seen yet, because no script error has been logged since. |
| Certificate code | Left out (`alias`) from the next deploy | same | Six packages of the passkey library read certificates Fluent never asks for. Without them a new copy starts sooner ([0536](../decisions/0536-the-worker-leaves-certificates-out.md)). Written by the same commands as Minify. |
| Smart Placement | Off | Off | Every request would pass through the placed Worker ([0306](../decisions/0306-learner-page-at-the-edge.md) keeps the page at the edge instead) |
| Bindings | `ASSETS`, `DB`, `OBJECTS`, `AUTH_LIMITER`, `REQUEST_LIMITER` | the same, plus `LEARNERS`, `ADMIN_ANALYTICS`; both sites get `USAGE_TALLY` with their next deploy | Production gets the last three with the release |
| Plain variables | `OTP_DELIVERY`, `OWNER_EMAIL`, `SENDER_EMAIL`, `PUBLIC_ORIGIN`, `VAPID_PUBLIC_KEY`, `GOOGLE_CLIENT_ID` | the same, plus `ADMIN_DATASET`, `MAIL_SLOTS` | None is secret |
| Secrets (names only) | `OTP_PEPPER`, `SESSION_PEPPER`, `PUBLISH_TOKEN`, `VAPID_PRIVATE_KEY`, `RESEND_API_KEY`, `GOOGLE_CLIENT_SECRET` | the same | Setup generates the first four and asks for the rest |

**Secrets not set on either site today** (each feature stays off or falls back until set): `TURNSTILE_SECRET_KEY` (human
check), `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` (Telegram alerts), `ANALYTICS_ACCOUNT_ID` and `ANALYTICS_TOKEN` (Admin
reads its totals from Analytics Engine, otherwise from D1), `KOFI_VERIFICATION_TOKEN`. `GITHUB_PROMOTE_TOKEN` belongs on
staging only and is not set yet, so the Publish to production button is not set up.

[Parity](deploy.md#staging-decision-0063) (`npm run check:parity`) compares the Wrangler files, secret names and two Admin
settings. **It cannot see the zone, the registrar or the notifications**, so this guide is where those are kept alike.

## Data

| Resource | Setting | Why |
| --- | --- | --- |
| D1 `fluent-core`, `fluent-staging-core` | Region ENAM (eastern North America), read replication off | There is no South America region. Each query from São Paulo costs about 124 ms. |
| R2 `fluent-objects`, `fluent-staging-objects` | Automatic location, **no public address, no custom domain, no `r2.dev` URL** | Every object is read through the Worker, at most twice per request, and only publishing writes ([0019](../decisions/0019-cost-ceiling.md)). A public bucket would break the cost ceiling. |
| Durable Objects | Class `LearnerStore`, migration tag `learner-v1`, on staging; class `UsageTally`, tag `usage-v1`, from the next deploy | Never delete either class: one holds learners' private stores ([deploy.md](deploy.md#learner-stores-0234)), the other the statistics on their way to Admin. Production gets both with the release. |
| Analytics Engine | One dataset per site | Needs `ANALYTICS_*` secrets to be read back |

## Email

- **Sign-in codes** go out through Resend from a subdomain kept for Fluent ([0107](../decisions/0107-resend-emails-sign-in-codes.md)).
  Keep Resend's open and click tracking off, because the code email promises neither.
- **Email Routing** is on for the root domain: one rule forwards one address at `barolab.dev` to the owner's own mailbox, and
  the catch-all rule exists but is off. It is the owner's mail, not Fluent's. Moving the domain moves it too.

## Outside Cloudflare, but needed to move

| Where | What must match | Why |
| --- | --- | --- |
| Google Cloud, OAuth client | Redirect URIs `https://fluent.barolab.dev/api/v1/auth/google/callback` and the staging one; authorized domain `barolab.dev` | Without them Sign in with Google (and the whole Admin) fails ([google-sign-in.md](google-sign-in.md)) |
| Resend | The verified sending domain and an API key limited to sending | Codes by email |
| GitHub | Environment `production` (main only, owner approves), environment `staging-security`, repository secrets named in `.github/workflows/` | The release gate and the weekly checks. Not readable from the cloud: check on GitHub. |
| The owner's Mac | `.fluent/` (Wrangler files, deployment records, publish tokens) and the audio folder | Setup and deploy read them. Git does not hold them. |

## The Free plan, and when to look again

The owner decided on 22 December 2026 to stay on Cloudflare's Free plan. Nothing in Fluent needs more today. Look again when one of
these happens (the numbers and what each change costs are in [scale.md](scale.md), section 6 and the table in 9.8):

- **Before a public launch** (press, a post that may spread): have Workers Paid ready to switch on, and set the daily sign-up cap in
  Admin > Overview as a brake.
- **About 4,000 daily learners**, half of the free 100,000 requests a day, or any day that ends in error 1027.
- **D1 at 250 MB**, about 250,000 accounts now that progress and daily statistics are kept in each learner's own store.
- **Abuse that one rate limiting rule and five custom rules cannot cover**, or the need for a bigger rate limit than 20 per 10 seconds.
- **Billing.** The budget alert is the only warning. R2 is the one product that bills past its free allowance (10 GB-month, 1 million
  writes, 10 million reads) once a payment method is on file ([0019](../decisions/0019-cost-ceiling.md)).

Once a month, while Fluent is small, check four numbers in the dashboard: Workers requests a day, D1 size, D1 rows written a day and
the reminders cron's CPU time ([0043](../decisions/0043-scale-measure-before-changing.md)). Moving to Workers Paid needs its own decision.

## DNSSEC

DNSSEC signs the zone, so a resolver can tell a real answer for `fluent.barolab.dev` from a forged one. It is free. The owner agreed on
22 December 2026 to turn it on once staging was verified, so a name problem cannot be mistaken for a release failure.

**State.** Turned on at 19:09 UTC on 22 December 2026, from DNS > Settings. The zone is signed (algorithm 13, the digest type 2 key), and Cloudflare
Registrar adds the key to the `.dev` registry by itself, which takes one to two days. Until then the status reads *pending*, a resolver finds
no key at the parent and answers as before, and nothing can break. The first checks, made right after turning it on: both sites, the sign-in
options, the MX, SPF, DKIM and DMARC records and the Email Routing status (ready) all answered through Google's and Cloudflare's resolvers.

**Validated on 23 December 2026 at 12:00 UTC.** The status was *active*, and the DS record was at the parent. Google's and Cloudflare's resolvers,
which check signatures, answered with the authenticated-data flag set and no error for the addresses of both sites, the MX, SPF, DKIM, DMARC
and sending records. Both sites and the sign-in options answered, and Email Routing was still *ready*. Nothing needed undoing.

- **Where.** The domain is registered at Cloudflare Registrar, so Cloudflare adds the delegation signer (DS) record for you: in Domain
  Registration > Manage Domains > `barolab.dev` > Configuration > Enable DNSSEC (or DNS > Settings > DNSSEC). The registrar notices the
  new key within one to two days, and the status changes from pending to active.
- **Before.** Write down the records (the table in [Domain and DNS](#domain-and-dns): two proxied names, the mail records, Email Routing's
  MX, SPF and DKIM, Resend's three records and the DMARC record).
- **After.** From two public resolvers (for example 1.1.1.1 and 8.8.8.8, through their DNS over HTTPS pages) ask for `A` or `AAAA` of both
  sites and for the `MX` and `TXT` records, and see the answers validated (the `AD` flag). Open both sites. Send one mail to the
  Email Routing address.
- **Undo, in this order.** First turn DNSSEC off at the registrar, which removes the DS record. Keep Cloudflare signing the zone until the DS
  has expired everywhere: wait one and a half times its TTL (`dig DS barolab.dev` shows it; for a 24 hour TTL, 36 hours). Only then are the keys
  removable. Turning signing off first would make every validating resolver answer with an error for the whole domain: both sites and the mail.

## What stays off on purpose

| Option | Why not |
| --- | --- |
| 0-RTT | A request sent before the handshake can be replayed. Some GETs change state (the session renewal at `/api/v1/me`, the Google callback). The gain is about 25 to 30 ms. |
| Auto Minify, Rocket Loader, Polish, Mirage | Fluent's files are named by their own bytes and verified against them. Any change at the edge would make a copy fail its check, and the Content Security Policy refuses scripts Cloudflare injects. |
| Early Hints | Needs `Link` headers and helps only a first visit; the service worker and the page at the edge already cover launches. It is a zone setting, so it cannot be tried on staging alone. |
| Speed Brain | Prefetches the next page. Fluent moves between screens inside one page, so there is nothing to prefetch, and every extra request spends the free day. |
| Smart Placement | See [The Workers](#the-workers). |
| Smart Tiered Cache, Argo, Cache Reserve | Little or nothing to gain: the page is at the edge, and the files are immutable and small. Argo and Cache Reserve are paid. |
| `cross_version_cache` | Would keep `/sw.js` and the page alive across a deploy, which breaks the escape hatch ([0306](../decisions/0306-learner-page-at-the-edge.md)). |
| Bot Fight Mode | See [Security](#security). |

## Worth changing, and not done

- **Turnstile.** Free. Turn it on if sign-up abuse appears or before a public launch: create a Managed widget for both
  hostnames, then give each site the keys with `setup:cloudflare` (`--turnstile-site-key`, `--turnstile-secret`).
- **Account tokens.** Give every token only what its job needs and an expiry. `setup:promote` asks for the Edit Cloudflare Workers
  template plus D1 Edit, which is the pattern to follow ([deploy.md](deploy.md#publish-to-production-from-staging-decision-0081)).
- **Secrets that exist only in Cloudflare.** Setup generates `OTP_PEPPER`, `SESSION_PEPPER` and `VAPID_PRIVATE_KEY` and never
  writes them to disk, and Cloudflare cannot show a secret again. In a new account they are new, so every learner is signed out
  once and push subscriptions must be made again. Progress is not lost ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)).

## Where the records and the account disagree

| Record | Says | The account on 22 Dec 2026 |
| --- | --- | --- |
| [0456](../decisions/0456-staging-beacon.md), [deploy.md](deploy.md#own-domain-0123) | Turn Web Analytics off for staging only | Off for both hostnames, widened on 22 Dec (the same Content Security Policy refuses the script on production) |
| [0014](../decisions/0014-open-sign-up-and-abuse-protection.md) | A WAF rate limiting rule on `/api/v1/auth/*` exists | There was none. Created on 22 Dec. |
| [0014](../decisions/0014-open-sign-up-and-abuse-protection.md), [deploy.md](deploy.md#protection-against-abuse-decision-0014) | Turnstile protects the email screens | No widget; the human check is off on both sites |
| [deploy.md](deploy.md#own-domain-0123) | The sender's records are `send.fluent`, `resend._domainkey.fluent` and `_dmarc.fluent` | `send.fluent`, `rsend.fluent` and `resend._domainkey.fluent`; DMARC is `_dmarc` at the root |
| [0073](../decisions/0073-getting-the-most-from-http3.md) | HTTP/3, 0-RTT, Early Hints and compression rules need a custom domain | There is one now. HTTP/3 and automatic compression are on; the others were weighed and left off (see above). |
| [0237](../decisions/0237-admin-analytics.md), [0242](../decisions/0242-owner-alerts.md) | Admin reads Analytics Engine; Telegram alerts | The `ANALYTICS_*` and `TELEGRAM_*` secrets are not set on either site |
| [0306](../decisions/0306-learner-page-at-the-edge.md) | The learner page is kept at the edge | Only on staging, until the production release |

## A new account, step by step

Never tried end to end. Rehearse it on a spare Cloudflare account before relying on it.

1. **Domain.** Add the domain to the new account (or transfer the registration), wait until it is active, and re-create the mail
   records (Email Routing, Resend) and the owner's mail rules. Keep the same hostnames: a phone keeps the app under the address
   it came from, and a phone cannot follow a move to a new one ([0123](../decisions/0123-fluent-has-its-own-address-and-the-old-one-stays.md)).
2. **Zone settings by hand**, in this order: Always Use HTTPS on, Minimum TLS 1.2, the rate limiting rule, the Configuration Rule
   that disables Real User Monitoring, the DDoS alert and the budget alert, Bot Fight Mode off, no custom rules.
3. **Tools on the Mac.** `npm ci`, `npx wrangler login` for the new account.
4. **Production, then staging**, on a main commit that passed Full: `npm run setup:cloudflare -- --owner <owner> --domain <host>`,
   then the same with `--staging` and `--domain <staging host>`. Each run creates D1 and R2, applies migrations, deploys, sets the
   generated secrets and publishes. Add `--sender`, `--google-json`, `--turnstile-*` as needed. Wait for each address to answer.
5. **Outside services**: Google redirect URIs, the Resend domain and key, GitHub environments and secrets (`npm run setup:promote`
   with a token from the new account), Telegram if used.
6. **Check.** `npm run check:parity`, `npm run check:headers`, `npm run check:site -- --staging`, then a real sign-in and a study session on a
   phone, then this guide's tables against the new account.
7. **Data, only when moving real learners.** D1 can be exported and imported with Wrangler. Published files and audio are rebuilt
   by publishing from the Mac, which holds the audio. The learners' Durable Object stores have no export tool. Phones keep their
   own progress and the account keeps saved batches ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)),
   so the plan is a short window where phones save again. All of step 7 is untested.

What learners notice: with the same hostnames, one sign-in again and a push permission again. With another hostname, an installed
copy keeps opening offline but never updates ([0500](../decisions/0500-each-site-has-one-address.md)).

## Check the account

```bash
npm run check:parity                     # Wrangler files, secret names, shared admin settings
npm run check:headers                    # security headers, against npm run dev
curl -sI https://staging.fluent.barolab.dev/ | grep -iE 'alt-svc|content-encoding|strict-transport'
curl -sI http://staging.fluent.barolab.dev/ | head -1                      # 301 to https
```

For the zone, open the dashboard pages named in each table and compare. Security rules lists the rate limit, Rules > Overview the
Configuration Rule, Notifications the two alerts, SSL/TLS > Edge Certificates the HTTPS and TLS values, Network the HTTP/3 switch.
