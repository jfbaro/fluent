# 0025 Quality, performance and security checks in CI

**Current scope.** The original job selection is superseded by [0178](0178-release-on-demand.md),
[0198](0198-light-and-full.md) and [0205](0205-full-repository-security.md). See
[0207](0207-full-before-publish.md) for publication and [0246](0246-staging-response-checks.md) and
[0247](0247-staging-cache-checks.md) and [0432](0432-weekly-security.md) for required staging evidence and the weekly schedule.

**Status.** Accepted, amended by [0054](0054-the-repository-is-public.md): the repository is public now.

**Decision.** Besides the checks in [0016](0016-repository-ci-and-no-regressions.md), every change is measured the way a
learner's phone meets it (Lighthouse, installability, security headers, download sizes) and scanned for security
problems (dependencies, code, secrets, workflows). Every tool is free and runs inside GitHub Actions, so nothing
leaves the repository and nothing needs an account. Budgets start from the measured baseline with some headroom, so
CI is green on day one and goes red when a change makes things worse.

**Why these tools.** The repository is private on GitHub's free plan. There, CodeQL, GitHub secret scanning and the
dependency review action need GitHub Advanced Security, which is paid. Free tools that run in the job take their
place:

| Instead of | Fluent uses | What it catches |
| --- | --- | --- |
| CodeQL | Semgrep Community Edition with the security rules of `semgrep/semgrep-rules` at a pinned commit | Injection, unsafe HTML, weak crypto, unsafe regular expressions and similar in JavaScript and TypeScript |
| Secret scanning | gitleaks over the whole history of the commit under test | Keys and tokens in any commit; published test values are allowed by name in `.gitleaks.toml` |
| Dependency review | `npm audit` (high and critical fail) and `npm audit signatures` | Known vulnerable packages; packages whose registry signature or provenance does not verify |
| (nothing) | zizmor | Workflow mistakes: script injection, over-broad tokens, unpinned third-party actions |

Lighthouse 12 and later no longer score PWAs, so installability is asked of Chrome directly
(`Page.getInstallabilityErrors`), for the learner and the admin. Lighthouse runs from its Node package with reports
kept as CI artifacts; nothing is uploaded to a public report server.

**What runs where.**

| Workflow | When | Jobs |
| --- | --- | --- |
| `quality.yml` | Ready pull requests and `main` (drafts skip it) | Bundle size, security headers, Lighthouse with installability, frame pacing (report only) |
| `security.yml` | Every pull request, `main`, and Mondays at 06:00 UTC | Dependency advisories and signatures; gitleaks; Semgrep and zizmor |

They are separate files from `ci.yml` so they can change without touching it. Each command also runs locally:
`npm run check:size`, `check:headers` and `test:lighthouse` against `npm run dev`; `check:code-scan` needs Semgrep
(`pipx install semgrep`).

**Budgets** (`tools/quality/budgets.json`). Baseline measured on 12 December 2026 against a local Worker:

| Lighthouse (mobile, simulated slow 4G) | Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- | --- |
| Learner sign-in, study, library, progress, settings | 99 to 100 | 100 | 100 | 100 |
| Admin sign-in (desktop) | 100 | 100 | 96 | 100 (88 until 22 December 2026, before its meta description) |

- Every page must keep performance at 85 or more, accessibility, best practices and SEO at 100. The admin sign-in may
  stay at 96 for best practices: it logs a 401 while it checks who is signed in, which is deliberate: a quiet console
  would need the server to answer that check another way, for a private page. Its SEO is 100 since [0560](0560-scroll-areas-keep-their-own-layer.md) gave
  the page a meta description; it stays `noindex`.
- SEO leaves out "page is blocked from indexing": search engines are kept out on purpose (`noindex` on the learner
  page since [0047](0047-link-previews.md)).
- Lab Web Vitals on every page: LCP at most 2.5 s and CLS at most 0.1 (Google's "good" thresholds), FCP at most
  1.8 s, total blocking time at most 500 ms as the lab stand-in for interaction delay. Each page runs three times
  and the median run counts: on GitHub's runners blocking time on the signed-in screens measured 270 to 324 ms in a
  single run and 261 to 343 ms as the median of three (0 to 142 ms on a quieter machine), with performance 92 to 95.
  The budgets leave room for that noise and still fail on a real slowdown. Real phones report their own
  timings through usage statistics ([0011](0011-usage-statistics.md)).
- Download sizes, gzipped where they travel gzipped: learner scripts 105 KB (89 today), styles 10 KB (7.6), fonts
  80 KB (73), service worker 12 KB (8.6), admin scripts 40 KB (32.6), admin styles 5 KB (3.1), and the offline
  release a phone stores before it can study offline 3,000 KB (2,527).
- Security headers: every document has a Content Security Policy with no `unsafe-eval` or inline scripts,
  `frame-ancestors 'none'`, `base-uri 'none'`; every response has `nosniff`, HSTS of at least about four months,
  `DENY` framing, a same-origin opener policy and a Referrer-Policy; API answers are `no-store`; hashed assets are
  `immutable`. The expectations are written in the check itself, so weakening a header needs two edits.

Raising a budget is allowed when the change is worth it; say so in the pull request.

**Reviewed findings.** Semgrep's first run found four lines that are safe: two regular expressions built from
escaped or constant text and two HTML templates filled with our own constants. Each carries a `nosemgrep` comment
with the reason. Any new finding fails the job.

**Still to do.**

- Turn on Dependabot alerts and Dependabot security updates in the repository settings (Security › Code security).
  Both are free on private repositories.
- Pin GitHub's own actions to commit hashes too, and set `persist-credentials: false` in `ci.yml`, once the open
  changes to `ci.yml` have merged (the zizmor configuration notes the exception).

**Budget of runner minutes.** The quality job takes about five minutes and the security jobs about four in total, on
top of the roughly 20 minutes of a full `ci.yml` run. That still leaves room for about 60 full runs a month in the free
2,000 minutes.
