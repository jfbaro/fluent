# Fluent commandments

The rules every change follows, whoever writes it: the owner, Claude Code, Codex or anyone else. They keep the code
easy to find your way around and easy to reason about. Each rule says why, so you can tell when a case is new.

Decisions in [`decisions/`](decisions/README.md) still win where they are more specific. When a rule here no longer
fits, change it with a decision record, not by ignoring it ([0040](decisions/0040-engineering-commandments.md)).

The numbers follow the order of reading. When a rule is added, moved or joined to another, the numbers after it and
every citation change in the same pull request; `tools/quality/commandments.test.mjs` finds the ones left behind
([0515](decisions/0515-prune-and-renumber.md)).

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
3. **One job, one name.** A function or module does one thing, and its name says what. If the honest name needs "and",
   split it. Verbs for actions (`stage()`, `uploadIfDue()`), nouns for values (`shownFace`). Why: a reader should know
   what a call does without opening it.
4. **Put it where its users can reach it.**

   | Used by | Lives in |
   | --- | --- |
   | Learner, admin and Worker, or a contract between them | `packages/shared/src/` |
   | One app's logic | that app's `src/lib/<context>/`, as a plain `.ts` module with a unit test |
   | Which browser or OS the learner runs on | `apps/learner/src/lib/platform/` (rule 21) |
   | One app's repeated piece of screen | `src/components/`, named after what the learner sees |
   | Worker requests and responses | `worker/src/http.ts`; hashing and secrets in `worker/src/crypto.ts` |
   | Colours, sizes, radii, durations, easing | `packages/shared/src/tokens.css` |
   | Copy | `apps/learner/src/lib/i18n/strings.ts` (English) and `strings-pt-br.ts`, `strings-es.ts`, `strings-fr.ts` beside it |

5. **Extract on the second use, not the first.** No layers, options or generic helpers for a case that does not exist
   yet. Why: a guessed abstraction is harder to read than two plain lines.
6. **Keep screens thin.** Logic that can be tested without a browser (dates, scheduling, sorting, formatting,
   validation) lives in `lib/` with a unit test. Screens wire state to markup. Why: logic in a `.svelte` file is only
   reachable through a browser test.

## 2. Shape

Each rule here answers the same question: when this needs to change, how much else has to change with it?

7. **One purpose, one reason to change.** Everything in a module serves its one task. If two halves never call each
   other, they are two modules, and a helper that serves something else moves to where that something lives. The
   scheduler changes when the study rules change, never because a screen moved. Why: a change in one concern cannot
   break another, and there is no `utils` that everyone imports and nobody owns.
8. **Separation of concerns.** Storage (`db.ts`, D1), rules (`scheduler.ts`, `progress.ts`), screens (`screens/`) and
   transport (`api.ts`, `http.ts`) stay apart. A screen does not open IndexedDB; a rule does not touch the DOM. Why:
   each layer can be tested and replaced alone.
9. **Bounded contexts.** Study, Library, Progress, Settings, sign-in, publication and usage statistics each own their
   data and words. They talk through the types in `packages/shared` or a small exported function, not by reading each
   other's internals. Why: a word like "card" or "day" means one thing inside each context.
10. **Loose coupling.** Depend on as little as possible, and on what is stable: a type or a function, not a module's
    private state. Pass in what a function needs instead of reaching for a global. Why: fewer dependencies, fewer
    surprises when something moves.
11. **Refactor fearlessly.** When new work lands in an area, reshape the code around it so the rules above still hold,
    even if that means a large refactor. The tests are the safety net: make them green before you start and keep them
    green after. Do the refactor in its own commit, or its own pull request when it is big, so a reviewer sees
    structure and behaviour separately. Why: code that is never reshaped decays with every feature.

## 3. Names

12. **Use the product's words.** Card, personal expression, rating, hide, daily plan, swipe layout, release, usage
    statistics, sign up, block: the same word in code, copy, tests and docs as in
    [`product/requirements.md`](product/requirements.md). Why: one concept, one word, one search.
13. **Follow the naming table** in [`AGENTS.md`](../AGENTS.md#naming): kebab-case files, PascalCase components named
    after what the learner sees, units as suffixes (`activeMs`, `storageMb`), `/api/v1/<resource>` paths, plural
    snake_case tables. No abbreviations a newcomer would have to guess.
14. **Every module says what it is for.** A source file opens with one or two sentences on its job and the decision
    behind it, not on how it works. A file whose honest summary needs "and" is two files (rule 3). Why: a newcomer
    reads the first lines of a file to decide whether it is the one they need.

## 4. Structure

15. **Every file has one home.** `apps/learner`, `apps/admin`, `worker`, `packages/shared`, `content`, `tools`,
    `tests`, `docs` ([`architecture/README.md`](architecture/README.md)). A new top-level folder or a new dependency
    needs a decision record. Why: a small, known map is what makes the code navigable.
16. **One server, one language.** All server code is the one Cloudflare Worker, in TypeScript, with D1, private R2,
    per-account SQLite Durable Objects and anonymous Analytics Engine totals
    ([0001](decisions/0001-one-worker-at-one-address.md)). Apps are Svelte 5 and TypeScript. No Node-only libraries in
    the Worker, no second UI framework.
17. **History is append-only.** Migrations are new files, never edited after release. Card IDs never change. Published
    objects are never overwritten. Why: phones and the database hold references to all three.
18. **No dead code.** `npm run check:unused` (knip) reports nothing. Delete what is no longer used rather than
    commenting it out.
19. **The system diagrams change with the system.** Update [the diagrams](architecture/system-diagrams.md) in the same
    pull request as a change to a store, binding, service, queue, cron job or outside party. Include changes to which
    store a request reads or writes. Move built pieces from TARGET to AS-IS so the next reviewer can see what runs
    today ([0156](decisions/0156-architecture-diagrams-stay-current.md)).
20. **One folder per context.** Inside the learner's `lib/` and the Worker's `src/`, a module lives in the folder of
    the context it serves (`study/`, `listen/`, `progress/`, `sign-in/`, `release/`, `usage/` ...). The top level
    keeps only the shell and helpers every context uses. A flat folder (the Admin's `lib/` today) splits the same way
    once one context has three modules. A new context gets a folder and a row in the [code
    layout](architecture/README.md#code-layout) in the same pull request. Why: the folder tree is the map; a reader
    finds a feature by its name, not by searching.
21. **Ask the platform in one place.** The learner asks which browser, OS or capability it has only through
    `lib/platform/` (`platform.ts`, `home-screen.svelte.ts`, `haptics.ts` ...), by capability first and by name only
    when no capability check exists. Every engine-specific branch is listed in the [platform
    register](quality/platform-optimisations.md) with its standard fallback (rule 40). Why: when a browser changes,
    one folder and one register tell you everything that depends on it.

## 5. Security

22. **The server trusts nothing it receives.** Read bodies with `readJson` (size cap) and fields with `str` (length
    cap) from `worker/src/http.ts`. Check access before reading private data. Use the account or Admin guard, a
    publisher or webhook token, or the documented public contract in [Worker routes](architecture/worker-routes.md).
    SQL uses bound parameters only, never values pasted into the query.
23. **Keep secrets out of Git, tests and logs.** Use Worker secrets and the designated GitHub secrets for workflows.
    Keep session fingerprints and verify code HMACs. Only relay mode needs a readable code for an administrator.
    Encrypt pending mail and remove it on delivery or cancellation ([0240](decisions/0240-paced-mail.md)). Use
    synthetic credentials in tests. CI scans the history with gitleaks.
24. **Headers come from one place.** Security headers and the Content Security Policy come from
    `packages/shared/src/security.ts`, for the Worker and the service worker alike. No inline scripts, no
    `unsafe-eval`, no `{@html}` with text from a person or the network, no new third-party origin without a decision.
25. **Keep the least data.** The learner's progress is kept in their own account, for changing phones, and read by
    their own phones only: never by an admin screen, never in a log, and a private note never goes to the editor
    ([0114](decisions/0114-progress-is-kept-in-the-learners-account.md)). With automatic saving off, send no progress
    until Save now. Only `POST /api/v1/progress/sync` exchanges batches and verified checkpoints with the learner's
    own store ([0233](decisions/0233-phone-checkpoints.md), [0234](decisions/0234-learner-store.md)). Usage reports
    contain counts and limited diagnostics, never card text or notes. With sharing off, an issue tap still sends an
    anonymous retry key ([0150](decisions/0150-issue-attempts.md)).

## 6. Offline first

Fluent is offline first, always. An installed app opens, studies, saves and undoes with no network, for as long as
the phone has none. The network only ever adds to it: new releases, recordings, backups, statistics. No change may
make the installed app wait for the network, need it, or lose anything without it
([0108](decisions/0108-every-release-is-rehearsed-on-old-phones.md)).

26. **The first card needs no network.** An installed learner with a ready account opens from local data. Defer
    sign-in and update checks until the first card renders. First setup and recovery on a new phone need a connection
    ([architecture](architecture/README.md#on-the-phone)).
27. **Every write survives.** A rating is one IndexedDB transaction; Undo always works; a failed save says so instead
    of pretending it worked. Updates apply only after every object is verified, and only at a navigation.
28. **No network is the normal case, not an error.** Every screen and every background job works, or waits quietly,
    with no network or a network that drops halfway. A failed request never blocks a screen, empties it or loops; a
    check that cannot reach the Worker keeps the release that works. Test the offline paths of every change: opened
    offline, the connection lost halfway, days without one.
29. **Nothing deletes the learner's data to fix something.** No update, rollback, rescue, ended session or message
    from the server clears IndexedDB, the review log, settings or work not yet sent. A rescue replaces code only: the
    service worker and release files. The Worker never sends `Clear-Site-Data` and never unregisters the service
    worker ([0109](decisions/0109-the-way-out-of-a-bad-release.md)). Only staging and a local Worker can make a test
    account start as new, and a phone in production refuses to ([0402](decisions/0402-start-as-new.md)).
30. **Every release reaches every phone, and can leave it.** Before either site takes a release, Full proves, in
    Chrome and Safari, that a phone on each listed production generation takes it: offline right after it is out, with
    the download cut off halfway, under its old service worker, then with the new one, signed in, with its history,
    and offline after; and that a Republish of the release before it goes back and forth. `npm run deploy` refuses
    production without that, and refuses while production serves a release the rehearsal does not start from
    (`tools/release/upgrade-bases.json`). Everything an old service worker relies on stays readable by it: `/sw.js` at
    the same address, public, never cached and never redirected; the learner page at `/` with its publication tags;
    the release manifest's schema; generations that only go up; the learner's address itself. A release needs no
    session: code, manifests and catalog text are served to anyone, so a phone whose sign-in ended still updates
    ([0113](decisions/0113-releases-need-no-session.md)).

## 7. Performance

31. **Meet the budgets, and keep them.** First card within 500 ms of a warm launch, a rating saved within 50 ms, at
    least 99% of frames on time, entry JavaScript and CSS within 150 KB gzip, subject to the [individual
    limits](../tools/quality/budgets.json) ([quality bar](product/requirements.md#quality-bar)). A pull request that
    raises a budget says why. CI blocks on what is the same every run; prove that a timing repeats before it blocks.
32. **Animate the compositor only.** Motion writes `transform`, `opacity` and CSS variables. No layout or style reads
    inside a frame, no animated `width`, `height`, `top` or `margin`. Why: that is what keeps a swipe at 60 frames a
    second, or 120 on a fast screen, on a mid-range phone.
33. **Keep every gesture fluid on Android and iOS.** Meet the 99% on-time frame target for each interaction on each
    phone, in the browser and installed. Follow the active refresh rate, including 90 and 120 Hz when available. At
    60, 90 and 120 Hz a frame has 16.7, 11.1 and 8.3 ms respectively. Check the first response, the whole movement and
    the landing. Averages across screens or platforms can hide a stall. Never force a faster rate with hidden
    scrolling or polling. Honour Reduce Motion and power saving. Run both engines and record what still needs a real
    phone using the [motion protocol](quality/performance-protocol.md#motion-on-phones)
    ([0295](decisions/0295-motion-on-both-phones.md)).
34. **Do the rest later.** Work the current screen does not need waits for idle time (`whenIdle` in
    `lib/platform/idle.ts`) or the next screen, and is split or cancelled when the learner touches the phone. A timer
    is not proof of idle time. Use a worker only when the measured gain is worth its transfer, lifetime and upkeep.
35. **Cache by how a file can change.** A file that never changes is named by its bytes and served `immutable` for a
    year (`IMMUTABLE` in `worker/src/http.ts`); a change gets a new digest and a new address. A file a deploy changes
    (`/sw.js`, the Admin shell) revalidates every time and answers 304 when unchanged. The learner page, which a
    publication changes, revalidates in the browser and stays at Cloudflare's edge until the publication purges it by
    tag at once ([0306](decisions/0306-learner-page-at-the-edge.md)). Personal or private answers are `no-store`.
    Never give a changing address a long lifetime, and never let a cache stand between a phone and `/sw.js`. Why: a
    phone downloads each byte once, and a release is visible the moment it is published.
36. **Measure whole journeys before optimising.** Compare the same journey before and after the smallest useful
    change, with the [performance protocol](quality/performance-protocol.md): startup, resume, touch to visible
    response, frames, saving, navigation, memory, energy and offline are measured apart. Report the spread, the device
    and the browser, not the best run. Keep the numbers in a file a tool
    can read. Emulation and `requestAnimationFrame` timing are not a real phone.
37. **Avoid work before speeding it up.** Prefer indexed queries, reuse, build-time computation, lazy execution of
    already cached modules and incremental updates over additional runtime machinery.
38. **Prepare speculatively, commit authoritatively.** Prepare likely visual states and content within memory and
    energy limits. Predictions never change ratings, authorisation, releases or durable state. Discard stale
    predictions and preserve transactions and Undo.
39. **Use the platform, not its accidents.** Prefer native scrolling and compositor animations when they do the same
    job. Never switch off zoom, selection, context menus or scrolling for looks. Respect assistive technology.
40. **Date every platform-dependent optimisation, and keep it replaceable.** It sits behind one small named boundary
    with a tested standard fallback, and has a row in the [platform register](quality/platform-optimisations.md):
    dates, versions, sources, measured gain, owner, tests and when to retire it. Check the active rows before every
    Fluent release and after a change of browser, OS, Cloudflare, framework or toolchain. A new dependency or a second
    implementation needs a measured net gain and a decision record. Never turn an unverified workaround into a
    permanent rule.

## 8. Design and UX

41. **The mockups decide.** Layout, hierarchy and wording follow `design/mockups/` (Day) and `design/rendered/night/`
    ([0003](decisions/0003-mockups-are-the-visual-authority.md)). Check `design/rendered/compare/` after a UI change.
42. **Tokens only.** Colours, radii, tap sizes, durations and easing come from `tokens.css`. A raw hex value, pixel
    size or millisecond count in a component is a bug, except brand marks drawn in their own colours (Google's logo).
43. **Reuse the pieces.** Sheets, toasts, toggles, segmented controls, the top bar and icons already exist in
    `components/`. A new screen is built from them. Why: the app feels like one app when its parts are the same parts.
44. **Every gesture has a button and a key.** Swipes go through the swipe layout (`lib/study/gestures.ts`), never a
    hard-coded direction, and each one has a button on the card and a key
    ([0052](decisions/0052-two-grade-card-as-built.md), [0059](decisions/0059-card-turns-both-ways.md)).
45. **Same word, four languages.** Keep learner copy in `strings.ts` and the Brazilian Portuguese, Spanish and French
    modules beside it. Keep the standalone offline page, public privacy page, mail and invitation messages in all four
    languages too. Admin uses its English document language. The sender chooses the invitation language separately
    ([0229](decisions/0229-admin-workspace.md)).
46. **Give the eye a single edge to follow.** On every screen and sheet, including new ones, align section headings,
    labels, explanations and dividers to the same start edge. The container sets the margins. Use the [shared type for
    each role](design/README.md#typography). Never retune a heading or a paragraph on one screen. Put a switch beside
    its label and the explanation across the full column below. Move a long value to its own line before narrowing the
    copy. Keep a clear gap between a focused field and the next line of text. A short centred block such as Support
    stays centred as a whole. Check real words in each supported language, Day and Night, at 320, 390 and 440 pt.
    Include double text and check triple text at 320 pt with system and bundled fonts. Test the edges, hierarchy and
    reading width even when everything fits ([0271](decisions/0271-reading-column.md)). Keep whole words together.
    Move a compound to the next line with its hyphen. Fit it there before allowing a break inside a word wider than
    the entire line ([0159](decisions/0159-whole-compounds.md), [0224](decisions/0224-fit-long-words.md)).

## 9. Accessibility

47. **WCAG 2.2 AA, Day and Night.** axe-core passes on every screen, sheet and guide. Touch targets are at least 44 pt
    (`var(--tap)`). Check 320 pt and enlarged system text, including 200% and 300% reflow
    ([0163](decisions/0163-system-text.md)). Wide Admin tables scroll within their panels. Compact desktop Admin
    controls follow [0142](decisions/0142-the-admin-is-set-for-a-desk.md).
48. **Reduce Motion is respected.** Every animation has a still or a short fade when Reduce Motion is on. Tokenised
    durations already collapse; motion written in script must check it.
49. **Everything works without a finger.** Every control has a label a screen reader can read, a visible focus and a
    keyboard path. VoiceOver and TalkBack are part of the real-phone pass.

## 10. Tests

50. **A bug fix starts with a failing test.** Write the test, watch it fail, then fix. When a person could see the bug
    in the app, its name ends with the next `(Rn)` from [`quality/regressions.md`](quality/regressions.md) and browser
    tests carry `@regression`; a fix to a test or a tool takes no number ([0510](decisions/0510-the-rule-of-done.md)).
    Never delete or weaken a regression test to make a change pass.
51. **New behaviour brings its test.** A unit test for logic, a browser test for a journey. What a person can count on
    is a promise of the [contract](product/contract.md), and its tests carry the ID
    ([0514](decisions/0514-the-contract.md)). Browser tests run in Chrome and Safari and are named for what a person
    sees.
52. **Say what ran.** A pull request lists the commands run and what they showed, and names what was not run (a real
    iPhone, a real Android phone).

## 11. How changes land

53. **Every decision gets a record.** A choice that sets or changes direction gets a short decision record in plain
    language: what was decided, why, and what it costs ([decisions](decisions/README.md)). Numbers are settled at
    merge time.
54. **Trunk-based.** `main` is the trunk and is always releasable. A branch lives for hours, not days, holds one small
    change, and merges as soon as its checks are green. Bring `main` into a branch often, because several agents work
    at once. Unfinished work merges behind a flag that is off in production (a named constant next to the code it
    guards), not on a branch; the flag goes away when the work ships
    ([0041](decisions/0041-trunk-based-development.md)).
55. **Only green pull requests merge; only fully tested commits ship.** Work on a branch, open a pull request with the
    template filled in, and merge only when every check is green on its latest commit: the quick checks, security, the
    smoke journeys and every journey of the areas it touches in Chrome and Safari
    ([0511](decisions/0511-journeys-of-the-area.md)). One agent merges at a time, on top of the latest `main`. Run
    Light between batches. Both sites require one complete manual Full run on the exact main commit, successful on its
    first attempt ([0198](decisions/0198-light-and-full.md), [0207](decisions/0207-full-before-publish.md)).
    Production also requires a green check of what staging serves
    ([0513](decisions/0513-verify-the-code-verify-staging.md)). Nobody pushes to `main`.
56. **Free tiers only.** A paid option needs a decision first. Keep the [cost ceiling](decisions/0019-cost-ceiling.md)
    and the explicit exceptions for the English recording run and domain ([0026](decisions/0026-free-tiers-only.md)).
    Quota pressure never authorises a plan change.

## 12. Documentation

57. **Write plainly.** Copy, docs, commit messages and decision records are short and plain. No filler, no em dashes.
58. **Say it once, say it short, and change it with the code.** A document states what is true today and points to the
    one place that owns a fact (a number lives in `budgets.json`, a route in the route table, a decision in its
    record) instead of copying it. Requirements, contract, decisions, diagrams and operating instructions change in
    the same pull request as the code. Delete what is stale rather than adding a correction beside it; an old decision
    stays and names the one that replaced it. Say what is verified and what is only expected. Why: two copies of a
    fact drift, and a long document goes unread.
59. **The README shows, it does not sell.** The repository's front page is for a stranger: what Fluent is, one picture
    of each main screen, how it is built (one diagram), how to run it, and where to read more. Pictures, commands and
    links before sentences. No claims a reader cannot check, no filler. Why: it is the first thing anyone sees, and it
    should look like the code: plain and exact.

## Before you open a pull request

Check the change against [the rule of done](done.md). It is the only checklist
([0510](decisions/0510-the-rule-of-done.md)).
