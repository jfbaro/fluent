# Fluent

Fluent is an offline-first phone app for adults learning advanced English
expressions and phrasal verbs. Recall an expression, turn the card and rate it
Missed it, Knew it or Mastered. FSRS schedules the next review. Listen plays
recent misses first and continues with the catalog. The learner interface
supports English, Brazilian Portuguese, Spanish and French.

Study writes to the phone first. Private account saving starts on and can be
switched off. Save now and a backup file give the learner control over copies.
Only the learner's own phones can read account progress. Optional usage
statistics contain counts and timings without card text or answers.

| Part | Path | Address |
| --- | --- | --- |
| Learner app (phone only) | `apps/learner` | `/` |
| Admin app (online, phone and desktop) | `apps/admin` | `/admin` |
| Cloudflare Worker, D1, Durable Objects, R2 and Analytics Engine | `worker` | `/api/v1` |

## Start

```bash
npm ci
npm run dev -- --owner you@example.com
```

Open http://127.0.0.1:8787 (sign-in codes print in the terminal) and http://127.0.0.1:8787/admin.

Changes go through pull requests with green CI: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Deploy

Use [Light between batches and Full before release](docs/operations/deploy.md#testing-between-batches-and-before-release).
Both sites require a complete Full run on the exact main commit. The
[release procedure](docs/operations/deploy.md#routine-release) stages and
checks the learner files before production can take the same release.

## Documentation

Start at [docs/README.md](docs/README.md). What comes next: [docs/backlog.md](docs/backlog.md). Coding agents
read [AGENTS.md](AGENTS.md).

## License

Fluent's code is open source under the [MIT license](LICENSE)
([decision 0122](docs/decisions/0122-fluent-is-open-source.md)). The license covers the code only. The expression
catalog and its texts in `content/`, the audio recordings, and the Fluent name, icon and brand are not covered: all
rights reserved. Files from others keep their own license, such as the Inter font
([`OFL-Inter.txt`](packages/shared/src/fonts/OFL-Inter.txt)).
