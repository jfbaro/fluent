# 0582 No promise is forgotten

**Accepted** on 23 December 2026. Closes backlog item 11.

Work that takes time (saving an answer, reading a file, asking the server) hands back a promise. When nobody waits for
it, a failure disappears without a trace, and the next line runs too early. In a test it is worse: the test passes or
fails by luck. Neither the type check nor a review finds this reliably, and the app, the Worker and the browser tests
are made of such work.

`npm run check:promises` reads every TypeScript, Svelte and tool file with its types and stops at:

- a promise nobody waits for, returns or catches. One meant to run on its own says so with `void`;
- an `if` that asks a promise instead of its answer, which is always true.

It runs on every pull request and in `npm run consolidate`. The pre-push hook leaves it out, because it takes about
half a minute. On the day it was added it read the whole repository and found nothing in the apps or the Worker. In the
tests it found two lines in one unit test, and four property tests that did not wait for their own result: with the rule
broken, the run went red, but the test itself said it had passed. Six promises were then forgotten on purpose (a learner
screen, an Admin screen, the service worker, the Worker, a browser test and a tool), and it named all six.

**Why ESLint, and only two rules.** It is the one tool that reads both languages with their types. Style stays
Prettier's and unused code stays knip's, so there is no list of preferences to argue about or keep up. The packages
are for development only: nothing reaches a phone or the Worker.

The same work showed that the unit tests of `packages/shared` were outside every type check. That folder now has its
own, in `npm run check`.
