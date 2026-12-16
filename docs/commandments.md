# Fluent commandments

The rules every change follows, whoever writes it: the owner, Claude Code, Codex or anyone else. They keep the code
easy to find your way around and easy to reason about. Each rule says why, so you can tell when a case is new.

Decisions in [`decisions/`](decisions/README.md) still win where they are more specific. When a rule here no longer
fits, change it with a decision record, not by ignoring it ([0040](decisions/0040-engineering-commandments.md)).

## Who Fluent is for

Added 14 December 2026 ([decision 0120](decisions/0120-who-fluent-is-for.md)). Fluent is for people who already
speak English well but not as their first language: mostly Brazilians and other Latin Americans who use English at
work, usually executives and professionals in senior roles. They want the expressions, idioms and phrasal verbs that
make them sound fluent in meetings, negotiations and writing, and they have little time.

Every feature and every line of copy is for that person. Before adding one, ask whether a busy executive who
already speaks good English would want it, use it and take it seriously. Prefer depth in the English they use at
work, and a calm, polished and efficient app, over extras that only fill the screen: no beginner content, no
childish games or rewards, nothing that wastes their time. When a request does not fit them, say so in the pull
request instead of building it.

## Order of priorities

Added 13 December 2026 ([decision 0068](decisions/0068-engineering-priorities-and-performance.md)).
Every change must satisfy these priorities, in this order:

1. Security and privacy.
2. Functional correctness, reliability, offline operation and data integrity.
3. User experience, intuitiveness and accessibility.
4. Maintainability and safe evolution.
5. Code quality, reuse, consistent naming and simplicity.
6. Current documentation, decisions, requirements and diagrams.
7. Ultra performance: startup, responsiveness, frame pacing, memory, CPU, energy and network efficiency.

Never improve a lower priority at the expense of a higher one. All seven are mandatory. Prefer solutions that
improve several together. Resolve conflicts explicitly in the pull request. If no solution satisfies the higher
priorities, do not ship it. A decision record may refine a rule but cannot silently waive the priority order.

## 1. Write it once

1. **Look before you write.** Before adding a function, search for one that already does the job. Start with
   `packages/shared/src`, `worker/src/http.ts`, `worker/src/crypto.ts`, `apps/learner/src/lib/` and
   `apps/learner/src/components/`. Why: two versions of the same thing drift apart, and a fix lands in only one.
2. **Two places make a function.** When the same behaviour appears in a second place, extract it into one function,
   module or component, and use it from both. Do it in the same pull request, and replace every copy you find. Why:
   one name to search for, one place to fix, one place to test.
3. **One job, one name.** A function or module does one thing, and its name says what. If the honest name needs
   "and", split it. Verbs for actions (`stage()`, `uploadIfDue()`), nouns for values (`shownFace`). Why: a reader
   should know what a call does without opening it.
4. **Put it where its users can reach it.**

   | Used by | Lives in |
   | --- | --- |
   | Learner, admin and Worker, or a contract between them | `packages/shared/src/` |
   | One app's logic | that app's `src/lib/`, as a plain `.ts` module with a unit test |
   | One app's repeated piece of screen | `src/components/`, named after what the learner sees |
   | Worker requests and responses | `worker/src/http.ts`; hashing and secrets in `worker/src/crypto.ts` |
   | Colours, sizes, radii, durations, easing | `packages/shared/src/tokens.css` |
   | Copy | `apps/learner/src/lib/strings.ts` (English) and `strings-pt-br.ts`, `strings-es.ts`, `strings-fr.ts` beside it |

5. **Extract on the second use, not the first.** No layers, options or generic helpers for a case that does not
   exist yet. Why: a guessed abstraction is harder to read than two plain lines.
6. **Keep screens thin.** Logic that can be tested without a browser (dates, scheduling, sorting, formatting,
   validation) lives in `lib/` with a unit test. Screens wire state to markup. Why: logic in a `.svelte` file is
   only reachable through a browser test.

## 2. Shape

Each rule here answers the same question: when this needs to change, how much else has to change with it?

7. **High cohesion.** What sits in one module works toward one purpose. If two halves of a file never call each
   other, they are two modules. Why: a reader finds everything about one thing in one place.
8. **Single responsibility.** A module has one reason to change. The scheduler changes when the study rules change,
   never because a screen moved. Why: a change in one concern cannot break another.
9. **Functional cohesion.** Every function in a module serves that module's one task. Helpers that serve something
   else move to where that something lives. Why: no grab-bag `utils` that everyone imports and nobody owns.
10. **Separation of concerns.** Storage (`db.ts`, D1), rules (`scheduler.ts`, `progress.ts`), screens
    (`screens/`) and transport (`api.ts`, `http.ts`) stay apart. A screen does not open IndexedDB; a rule does not
    touch the DOM. Why: each layer can be tested and replaced alone.
11. **Bounded contexts.** Study, Library, Progress, Settings, sign-in, publication and usage statistics each own
    their data and words. They talk through the types in `packages/shared` or a small exported function, not by
    reading each other's internals. Why: a word like "card" or "day" means one thing inside each context.
12. **Loose coupling.** Depend on as little as possible, and on what is stable: a type or a function, not a
    module's private state. Pass in what a function needs instead of reaching for a global. Why: fewer
    dependencies, fewer surprises when something moves.
13. **Refactor fearlessly.** When new work lands in an area, reshape the code around it so the rules above still
    hold, even if that means a large refactor. The tests are the safety net: make them green before you start and
    keep them green after. Do the refactor in its own commit, or its own pull request when it is big, so a reviewer
    sees structure and behaviour separately. Why: code that is never reshaped decays with every feature.

## 3. Names

14. **Use the product's words.** Card, personal expression, rating, hide, daily plan, swipe layout, release, usage
   statistics, sign up, block: the same word in code, copy, tests and docs as in
   [`product/requirements.md`](product/requirements.md). Why: one concept, one word, one search.
15. **Follow the naming table** in [`AGENTS.md`](../AGENTS.md#naming): kebab-case files, PascalCase components named
   after what the learner sees, units as suffixes (`activeMs`, `storageMb`), `/api/v1/<resource>` paths, plural
   snake_case tables. No abbreviations a newcomer would have to guess.

## 4. Structure

16. **Every file has one home.** `apps/learner`, `apps/admin`, `worker`, `packages/shared`, `content`, `tools`,
   `tests`, `docs` ([`architecture/README.md`](architecture/README.md)). A new top-level folder or a new
   dependency needs a decision record. Why: a small, known map is what makes the code navigable.
17. **One server, one language.** All server code is the one Cloudflare Worker, in TypeScript, with D1 and R2
    ([0001](decisions/0001-one-worker-at-one-address.md)). Apps are Svelte 5 and TypeScript. No Node-only libraries
    in the Worker, no second UI framework.
18. **History is append-only.** Migrations are new files, never edited after release. Card IDs never change.
    Published objects are never overwritten. Why: phones and the database hold references to all three.
19. **No dead code.** `npm run check:unused` (knip) reports nothing. Delete what is no longer used rather than
    commenting it out.
58. **The system diagrams change with the system.** [`architecture/system-diagrams.md`](architecture/system-diagrams.md)
    shows what runs today (AS-IS) and where it is going (TARGET). A change to a store, binding, service, queue, cron
    job or outside party, or to which store a request reads or writes, updates them in the same pull request; building
    a TARGET piece moves it into AS-IS ([0156](decisions/0156-architecture-diagrams-stay-current.md)). Why: a map that
    is wrong is worse than none, and a picture of the whole is how a newcomer and a reviewer see what a change touches.

## 5. Security

20. **The server trusts nothing it receives.** Read bodies with `readJson` (size cap) and fields with `str` (length
    cap) from `worker/src/http.ts`. Every handler checks who is calling first, with `requireUser` or
    `requireAdmin`. SQL uses bound parameters only, never values pasted into the query.
21. **Secrets live in Cloudflare.** `wrangler secret put`, never in the repository, a test or a log. Codes and
    sessions are stored as HMACs, compared with `safeEqual`. CI runs gitleaks over the history.
22. **Headers come from one place.** Security headers and the Content Security Policy come from
    `packages/shared/src/security.ts`, for the Worker and the service worker alike. No inline scripts, no
    `unsafe-eval`, no `{@html}` with text from a person or the network, no new third-party origin without a decision.
23. **Keep the least data.** The learner's progress is kept in their own account, for changing phones, and read by
    their own phones only: never by an admin screen, never in a log, and a private note never goes to the editor
    ([0114](decisions/0114-progress-is-kept-in-the-learners-account.md)). The learner can switch the copy off.
    Usage statistics are daily counts with no card or text ([0011](decisions/0011-usage-statistics.md)).

## 6. Offline first

Fluent is offline first, always. An installed app opens, studies, saves and undoes with no network, for as long as
the phone has none. The network only ever adds to it: new releases, recordings, backups, statistics. No change may
make the installed app wait for the network, need it, or lose anything without it. Rules 55 to 57 were added on 14
December 2026 ([0108](decisions/0108-every-release-is-rehearsed-on-old-phones.md)); numbers never change, so a new
rule takes the next free one.

24. **The first card needs no network.** No request, sign-in check or update check before the first card renders.
    Network work starts after it ([architecture](architecture/README.md#on-the-phone)).
25. **Every write survives.** A rating is one IndexedDB transaction; Undo always works; a failed save says so
    instead of pretending it worked. Updates apply only after every object is verified, and only at a navigation.
55. **No network is the normal case, not an error.** Every screen and every background job works, or waits quietly,
    with no network or a network that drops halfway. A failed request never blocks a screen, empties it or loops; a
    check that cannot reach the Worker keeps the release that works. Test the offline paths of every change: opened
    offline, the connection lost halfway, days without one.
56. **Nothing deletes the learner's data to fix something.** No update, rollback, rescue, ended session or message
    from the server clears IndexedDB, the review log, settings or work not yet sent. A rescue replaces code only:
    the service worker and release files. The Worker never sends `Clear-Site-Data` and never unregisters the service
    worker ([0109](decisions/0109-the-way-out-of-a-bad-release.md)).
57. **Every release reaches every phone, and can leave it.** Before production takes a commit, the update rehearsal
    proves, in Chrome and Safari, that a phone on each production release still in use takes it: offline right after
    it is out, with the download cut off halfway, under its old service worker, then with the new one, signed in,
    with its history, and offline after; and that a Republish of the release before it goes back and forth. `npm run
    deploy` refuses production without that, and refuses while production serves a release the rehearsal does not
    start from (`tools/release/upgrade-bases.json`). Everything an old service worker relies on stays readable by it:
    `/sw.js` at the same address, public, never cached and never redirected; the learner page at `/` with its
    publication tags; the release manifest's schema; generations that only go up; the learner's address itself. A
    release needs no session: code, manifests and catalog text are served to anyone, so a phone whose sign-in ended
    still updates ([0113](decisions/0113-releases-need-no-session.md)).

## 7. Performance

26. **Meet the budgets.** First card within 500 ms of a warm launch, a rating saved within 50 ms, at least 99% of
    frames on time, entry JavaScript and CSS within 150 KB gzip ([quality bar](product/requirements.md#quality-bar)).
    A pull request that raises a budget says why.
27. **Animate the compositor only.** Motion writes `transform`, `opacity` and CSS variables. No layout or style reads
    inside a frame, no animated `width`, `height`, `top` or `margin`. Why: that is what keeps a swipe at 60 frames a
    second, or 120 on a fast screen, on a mid-range phone.
28. **Do the rest later.** Work not needed for the current screen waits for idle time (`whenIdle` in `lib/idle.ts`)
    or the next screen. Measure motion with `lib/frames.ts` and `npm run test:perf`.

## 8. Design and UX

29. **The mockups decide.** Layout, hierarchy and wording follow `design/mockups/` (Day) and `design/rendered/night/`
    ([0003](decisions/0003-mockups-are-the-visual-authority.md)). Check `design/rendered/compare/` after a UI change.
30. **Tokens only.** Colours, radii, tap sizes, durations and easing come from `tokens.css`. A raw hex value, pixel
    size or millisecond count in a component is a bug, except brand marks drawn in their own colours (Google's logo).
31. **Reuse the pieces.** Sheets, toasts, toggles, segmented controls, the top bar and icons already exist in
    `components/`. A new screen is built from them. Why: the app feels like one app when its parts are the same parts.
32. **Every gesture has a button and a key.** Swipes go through the swipe layout (`lib/gestures.ts`), never a
    hard-coded direction, and each one has a button on the card and a key ([0052](decisions/0052-two-grade-card-as-built.md),
    [0059](decisions/0059-card-turns-both-ways.md)).
33. **Same word, four languages.** All copy lives in `strings.ts` (English) and its Brazilian Portuguese, Spanish
    and French modules beside it, and a term means the same thing on every screen.

## 9. Accessibility

34. **WCAG 2.2 AA, Day and Night.** axe-core passes on every screen, sheet and guide. Touch targets are at least
    44 pt (`var(--tap)`). Screens work at 320 pt wide and with 130% text.
35. **Reduce Motion is respected.** Every animation has a still or a short fade when Reduce Motion is on. Tokenised
    durations already collapse; motion written in script must check it.
36. **Everything works without a finger.** Every control has a label a screen reader can read, a visible focus and a
    keyboard path. VoiceOver and TalkBack are part of the real-phone pass.

## 10. Tests

37. **A bug fix starts with a failing test.** Write the test, watch it fail, then fix. Its name ends with the next
    `(Rn)` from [`quality/regressions.md`](quality/regressions.md); browser tests carry `@regression`. Never delete
    or weaken a regression test to make a change pass.
38. **New behaviour brings its test.** A unit test for logic, a browser test for a journey. Browser tests run in
    Chrome and Safari and are named for what a person sees.
39. **Say what ran.** A pull request lists the commands run and what they showed, and names what was not run (a real
    iPhone, a real Android phone).

## 11. How changes land

40. **Every decision gets a record.** A choice that sets or changes direction gets a short decision record in
    plain language: what was decided, why, and what it costs ([decisions](decisions/README.md)). Numbers are settled
    at merge time.
41. **Trunk-based.** `main` is the trunk and is always releasable. A branch lives for hours, not days, holds one
    small change, and merges as soon as its checks are green. Bring `main` into a branch often, because several
    agents work at once. Unfinished work merges behind a flag that is off in production (a named constant next to
    the code it guards), not on a branch; the flag goes away when the work ships
    ([0041](decisions/0041-trunk-based-development.md)).
42. **Only green pull requests merge; only fully tested commits ship.** Work on a branch, open a pull request with the
    template filled in, and merge only when every check is green on its latest commit: the quick checks and the
    smoke journeys in Chrome and Safari, about 5 minutes. Every journey runs on `main` after the merge, and a release
    goes out only from a commit whose full run is green
    ([0061](decisions/0061-quick-pull-requests-full-tests-before-a-release.md)). Nobody pushes to `main`.
43. **Free tiers only.** No service, plan or tool that costs money. A paid option needs a decision first. When a
    free limit is reached, Fluent stops for the day rather than sending a bill
    ([0019](decisions/0019-cost-ceiling.md)).
44. **Write plainly.** Copy, docs, commit messages and decision records are short and plain. No filler, no em
    dashes.

## 12. Sustained performance

45. **Measure before optimising.** Establish comparable baselines for actual user journeys and measure the
    smallest useful change. Report distributions, device and browser details, not just the best run.
46. **Avoid work before speeding it up.** Prefer indexed queries, reuse, build-time computation, lazy execution
    of already cached modules and incremental updates over additional runtime machinery.
47. **Protect the interaction path.** Defer, cancel or split background work; a timer is not proof of idle time.
    Use workers only when measured gains outweigh transfer, lifetime and maintenance costs.
48. **Prepare speculatively, commit authoritatively.** Prepare likely visual states and content within memory
    and energy limits. Predictions never change ratings, authorisation, releases or durable state. Discard stale
    predictions and preserve transactions and Undo.
49. **Use the platform, not its accidents.** Prefer native scrolling and compositor-eligible animations when
    equivalent. Verify actual presentation, not just callback rate. Do not globally disable zoom, selection,
    context menus or scrolling for cosmetic gains. Respect assistive technology, Reduce Motion and power saving.
50. **Date every platform-dependent optimisation.** Record date added, exact platform and tool versions, sources, measured benefit, code, owner,
    fallback, tests, last validation and retirement condition in the
    [platform optimisation register](quality/platform-optimisations.md). Link from the smallest relevant code
    boundary. Revalidate active entries before every Fluent release and each relevant browser, OS, Cloudflare, framework or
    toolchain releases. Remove obsolete workarounds. Never turn an unverified workaround into a permanent rule.
51. **Keep exceptional code replaceable.** Browser-specific fast paths need a small named boundary and tested
    standard fallback. No scattered version checks, new dependency or parallel implementation without measured
    net benefit and a decision record.
52. **Measure complete journeys.** Use the [performance protocol](quality/performance-protocol.md). Separate
    startup, resume, touch-to-visible response, frame pacing, rating durability, navigation, memory, energy and
    offline behaviour. Emulation and requestAnimationFrame timing are not physical-device measurements.
53. **Keep gains from regressing.** Record machine-readable evidence. Gate deterministic budgets in CI; prove
    timing repeatability before making noisy metrics blocking. Never weaken a test merely to make a change pass.
54. **Keep documentation and code together.** Update affected PRDs, ADRs, diagrams, contracts, tests and operating
    instructions in the same change. Preserve historic decisions and supersede explicitly. Separate hypotheses
    from implemented, verified behaviour.

## Before you open a pull request

- [ ] I searched for existing code before writing new code, and nothing is now written twice.
- [ ] Each module I touched still has one purpose; I reshaped what no longer did.
- [ ] The branch is small and a few hours old; unfinished work is behind a flag that is off.
- [ ] It fits who Fluent is for: an advanced, non-native English speaker, usually an executive, with little time.
- [ ] New names use the product's words and the naming table.
- [ ] No raw colours, sizes or durations; motion is `transform` and `opacity`; Reduce Motion is handled.
- [ ] Copy is in all four languages.
- [ ] Inputs are checked on the server; no learning history leaves the phone.
- [ ] Offline first: it works with no network and with one that drops halfway, and nothing it does deletes the
      learner's data. A change to how phones update keeps the update rehearsal green (rules 55 to 57).
- [ ] Tests: a failing test first for a bug, a test for new behaviour; I ran `npm run format`, `check`,
      `check:unused`, `npm test`, and for UI the browser tests of the screens I changed, `test:smoke` and
      `render:screens`.
- [ ] An architecture change updates the AS-IS and TARGET diagrams (rule 58).
- [ ] Any new decision has a record.

- [ ] The seven priorities are respected; platform-dependent fast paths are dated, registered and have tested fallbacks.
- [ ] Performance changes include comparable evidence or explicitly name missing validation.
- [ ] Affected requirements, decisions, diagrams and operational instructions are current.
