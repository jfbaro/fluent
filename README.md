# Fluent

A native-feeling, offline-first PWA for adults learning advanced English expressions and phrasal verbs:
one card at a time, turned over to its meaning and example, then marked Knew it or Missed it with a swipe or a tap;
FSRS spaced repetition; pronunciation audio for the expression, its meaning and its example; and Listen, a
hands-free review of the expressions the learner misses most. The interface speaks English, Brazilian Portuguese,
Spanish and French. Learning history stays on the phone; daily usage statistics help improve the app.

| Part | Path | Address |
| --- | --- | --- |
| Learner app (phone only) | `apps/learner` | `/` |
| Admin app (responsive, mobile first) | `apps/admin` | `/admin` |
| Server (Cloudflare Worker, D1, R2) | `worker` | `/api/v1` |

## Start

```bash
npm ci
npm run dev -- --owner you@example.com
```

Open http://127.0.0.1:8787 (sign-in codes print in the terminal) and http://127.0.0.1:8787/admin.

Changes go through pull requests with green CI: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Deploy

See [docs/operations/deploy.md](docs/operations/deploy.md). In short: `npx wrangler login`, then
`npm run setup:cloudflare -- --owner you@example.com` once, and `npm run deploy` for every release.

## Documentation

Start at [docs/README.md](docs/README.md). What comes next: [docs/backlog.md](docs/backlog.md). Coding agents
read [AGENTS.md](AGENTS.md).

## License

Fluent's code is open source under the [MIT license](LICENSE)
([decision 0122](docs/decisions/0122-fluent-is-open-source.md)). The license covers the code only. The expression
catalog and its texts in `content/`, the audio recordings, and the Fluent name, icon and brand are not covered: all
rights reserved. Files from others keep their own license, such as the Inter font
([`OFL-Inter.txt`](packages/shared/src/fonts/OFL-Inter.txt)).
