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

Every change follows [docs/commandments.md](docs/commandments.md).

1. Start from an issue, or open one (bug or improvement template).
2. Branch from `main`: `fix/short-name`, `feat/short-name`, `docs/short-name` or `chore/short-name`.
3. A bug fix starts with a test that fails without the fix, named with the next ID in
   [docs/quality/regressions.md](docs/quality/regressions.md).
4. Run `npm run format`, `npm run check`, `npm run check:unused`, `npm test`, and for screens or the service worker
   `npm run test:browser`. The pre-push hook runs the fast ones again.
5. Open a pull request and fill in the template. CI runs every check and every journey in Chrome and Safari.
6. Merge only when CI is green. Squash merge, with a title a learner or the owner would understand.

## Reviews by other tools

Any reviewer, human or AI, comments on the pull request. Findings that change behaviour become commits on the same
branch, so CI checks them too. A finding that is a real bug also gets a regression test.

## Releases

`npm run deploy` from an up-to-date `main` with green CI ([docs/operations/deploy.md](docs/operations/deploy.md)).
Only the owner deploys.
