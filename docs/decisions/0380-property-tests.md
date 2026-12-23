# 0380 Check the rules with generated cases, quickly in every run and for days on a Mac

Accepted on 20 December 2026. Adds a kind of test beside the unit, browser and crowd tests
([0263](0263-crowd-test.md)). Changes no behaviour of the app.

A unit test checks the cases its author thought of. The bugs that cost the most in Fluent came from the cases nobody
wrote down: an order of requests, a lost answer, an Undo on another phone, a long history, a deletion while a card
was on screen (R119, R120, R131, R133, R272 to R274). Jean asked for property-based tests where they pay off, and for a way to leave them running for
about 48 hours on the Mac, which costs no tokens and nothing on Cloudflare.

**Decision.**

- [fast-check](https://fast-check.dev) (MIT, a development dependency only, with its one dependency pure-rand)
  generates the cases and, when one fails, shrinks it to the smallest case that still fails.
- Each property states one rule of a decision in plain words and checks it on any case: against an independent model
  where there is one (byte ranges as RFC 9110 gives them, which change wins as 0115 states it, the days of use of
  0212, the checks the production gate needs), and otherwise against what the decision promises (every phone ends
  the same, a pass plays each expression once, a label changes only where it may).
- The properties live in `tests/properties/`, one file per context:

  | File | Rules |
  | --- | --- |
  | `progress-rules.test.ts` | The format of a change and a batch, which change wins in any order, what a checkpoint keeps (0114, 0115, 0233) |
  | `progress-sync.test.ts` | Phones running the learner's own sync code against the Worker's, in memory, with lost, repeated and refused requests, two tabs at once, clocks off by minutes to days, restores from a backup and checkpoints: every phone and a new one end the same |
  | `progress-connection.test.ts` | One phone's own saving engine while the browser is right or wrong about the connection: the account holds every answer once, and Fluent says that all is saved only when it is (0594) |
  | `study-plan.test.ts` | One rating, the day's plan, a whole day of study in 12 time zones, the learner's calendar, the swipe layout (0030, 0057, 0070, 0110, 0130, 0370) |
  | `listen-pass.test.ts` | A Listen pass while the learner stops, shuffles, misses and hides (0071, 0099) |
  | `text.test.ts` | Curly punctuation, words that never break at a hyphen, the largest size that fits, facts on one line (0048, 0159) |
  | `library-files.test.ts` | Byte ranges, bytes as text, library packs and the runs a phone lacks, the download window, Smart download (0073, 0226, 0350, 0351) |
  | `release-gate.test.ts` | The production gate in any order of checks and attempts, the release manifest (0061, 0063, 0108) |
  | `invitations.test.ts` | Days of use that earn invitations, a code typed or pasted (0157, 0212) |

- `npm test` runs every property for a fixed number of cases from seed 380, so every machine and every pull
  request sees the same cases. All of them take about 6 seconds. `npm run test:properties` runs only these.
- `npm run test:soak` is the long run (`tools/quality/soak/`). It runs rounds until its time is up, 48 hours unless
  `--hours` says otherwise. Each round has its own seed, each property runs for 2 minutes (`--minutes`) instead of a
  count, at low priority on half the cores (`--workers`). Nothing may reach the network: `fetch` and `WebSocket`
  throw. It never touches a site. Everything goes to `build/soak/`: `summary.md` with the cases each property
  checked and each kind of failure once, with how often it came back, its smallest case and the command that replays
  it (seed and path), and `state.json`, so the same command picks up after Ctrl+C or a restart. A round cut short
  runs again with its seed. On a Mac it keeps the computer awake while it runs.
- A failure the soak finds is a bug like any other: it gets a regression test that fails, then the fix (AGENTS.md).
  The soak never changes code.
- Code that needs a browser stays with the browser tests: screens, motion and the service worker. The service
  worker's cleanup runs inside `service-worker.ts`; a property test of it would first need it moved into its own module,
  which is a planned change to the service worker (CLAUDE.md), not part of this one.

**What it found at once.**

- R390: a phone that sent its batches while it read a checkpoint ended with its cursor on the checkpoint. After the
  store was restored to a backup from before that checkpoint, nothing told it to send them again. Fixed: sent batches
  stay sealed until the cursor has passed them.
- R391: a phone whose clock ran behind stamped the learner's newest setting, estimate, hide or note earlier than the
  value it replaced, so that phone showed the new choice and every other phone kept the old one. Fixed: a change is
  stamped after the value it replaces (`changeAt`).
- R392: a store restored to an older backup, then a checkpoint made by another phone before the affected phone
  comes back. The Worker checked a phone's cursor only when it was at or after the checkpoint, so the batches the
  restore lost were never asked for again and the other phones never got them. Fixed by
  [0381](0381-cursor-behind-the-checkpoint.md), which Jean chose as its own pull request.
- The download window never goes below 4 files, so it would exceed a limit under 4. The app passes 128 and 16, so
  the property draws limits of 4 and more.

**Consequences.** `npm test` takes about 6 seconds longer. `npm run check` also type-checks the property tests: those
that run the Worker's code use Cloudflare's types beside the browser's (`tests/properties/tsconfig.worker.json`),
so the root names `@cloudflare/workers-types`, the version the Worker already uses. A soak on the Mac costs no tokens
and no Cloudflare requests. The fixes of R390 and R391 add 0.1 KB to the launch scripts, which stay within their
budget, and 0.5 KB to the offline release (5,214.6 to 5,215.1 KB), whose budget rises from 5,215 to 5,216 KB.
