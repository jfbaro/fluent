# Working on Fluent

For the owner, for anyone he invites, and for coding agents. Agents also follow [AGENTS.md](AGENTS.md).

## Set up

```bash
nvm use            # Node from .nvmrc
npm ci             # dependencies and the pre-push hook
npm run dev -- --owner you@example.com
```

Open http://127.0.0.1:8787 (sign-in codes print in the terminal) and http://127.0.0.1:8787/admin.

## Make a change

Every change meets the ten items of [docs/done.md](docs/done.md). The [commandments](docs/commandments.md) say why.

1. Start from an issue, or open one (bug or improvement template).
2. Branch from `main`: `fix/short-name`, `feat/short-name`, `docs/short-name` or `chore/short-name`.
3. A bug fix starts with a test that fails without the fix. A bug a person could see in the app takes the next ID in
   [docs/quality/regressions.md](docs/quality/regressions.md).
4. Run `npm run format`, `npm run check`, `npm run check:unused`, `npm test`, and for screens or the service worker
   `npm run test:area` and `npm run test:smoke`.
   The pre-push hook runs the fast ones again.
5. Fill in the pull request template. The job Done reads it. Pull requests also run quick checks, security checks,
   the smoke journeys and every journey of the areas they touch in Chrome and WebKit.
6. Squash merge only with green CI, one pull request at a time, on top of the latest `main`. Use a title the learner or owner would understand.
   Run `npm run test:light` between batches. Preserve the first failure and fix it
   through a pull request. Full starts manually on main.

## Reviews by other tools

Any reviewer, human or AI, comments on the pull request. Findings that change behaviour become commits on the same
branch, so CI checks them too. A finding that is a real bug also gets a regression test.

## Releases

Only the owner deploys. Follow the [release guide](docs/operations/deploy.md#routine-release).
Start `npm run test:full` from clean main. Check the first attempt of the complete
run for that commit before either site changes. Staging goes first, then
`npm run verify:staging`. Production requires both and the matching staging pass, and
takes the files that staging served.
