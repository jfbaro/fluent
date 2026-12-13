# Fluent commandments

The rules every change follows, whoever writes it: the owner, Claude Code, Codex or anyone else. They keep the code
easy to find your way around and easy to reason about. Each rule says why, so you can tell when a case is new.

Decisions in [`decisions/`](decisions/README.md) still win where they are more specific. When a rule here no longer
fits, change it with a decision record, not by ignoring it ([0040](decisions/0040-engineering-commandments.md)).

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
   | Copy | `apps/learner/src/lib/strings.ts` |

5. **Extract on the second use, not the first.** No layers, options or generic helpers for a case that does not
   exist yet. Why: a guessed abstraction is harder to read than two plain lines.
6. **Keep screens thin.** Logic that can be tested without a browser (dates, scheduling, sorting, formatting,
   validation) lives in `lib/` with a unit test. Screens wire state to markup. Why: logic in a `.svelte` file is
   only reachable through a browser test.

Known copies to fold together next: the Reduce Motion check (`matchMedia('(prefers-reduced-motion: reduce)')`) is
written out in six script files and belongs in `lib/platform.ts`; four components write `44px` instead of `var(--tap)`;
some transitions write their own milliseconds and easing instead of `--dur*` and `--ease-*`.

## 2. Names

7. **Use the product's words.** Card, personal expression, rating, hide, daily plan, swipe layout, release, usage
   statistics, sign up, block: the same word in code, copy, tests and docs as in
   [`product/requirements.md`](product/requirements.md). Why: one concept, one word, one search.
8. **Follow the naming table** in [`AGENTS.md`](../AGENTS.md#naming): kebab-case files, PascalCase components named
   after what the learner sees, units as suffixes (`activeMs`, `storageMb`), `/api/v1/<resource>` paths, plural
   snake_case tables. No abbreviations a newcomer would have to guess.

## 3. Structure

9. **Every file has one home.** `apps/learner`, `apps/admin`, `worker`, `packages/shared`, `content`, `tools`,
   `tests`, `docs` ([`architecture/README.md`](architecture/README.md)). A new top-level folder or a new
   dependency needs a decision record. Why: a small, known map is what makes the code navigable.
10. **One server, one language.** All server code is the one Cloudflare Worker, in TypeScript, with D1 and R2
    ([0001](decisions/0001-one-worker-at-one-address.md)). Apps are Svelte 5 and TypeScript. No Node-only libraries
    in the Worker, no second UI framework.
11. **History is append-only.** Migrations are new files, never edited after release. Card IDs never change.
    Published objects are never overwritten. Why: phones and the database hold references to all three.
12. **No dead code.** `npm run check:unused` (knip) reports nothing. Delete what is no longer used rather than
    commenting it out.

## 4. Security

13. **The server trusts nothing it receives.** Read bodies with `readJson` (size cap) and fields with `str` (length
    cap) from `worker/src/http.ts`. Every handler checks who is calling first, with `requireUser` or
    `requireAdmin`. SQL uses bound parameters only, never values pasted into the query.
14. **Secrets live in Cloudflare.** `wrangler secret put`, never in the repository, a test or a log. Codes and
    sessions are stored as HMACs, compared with `safeEqual`. CI runs gitleaks over the history.
15. **Headers come from one place.** Security headers and the Content Security Policy come from
    `packages/shared/src/security.ts`, for the Worker and the service worker alike. No inline scripts, no
    `unsafe-eval`, no `{@html}` with text from a person or the network, no new third-party origin without a decision.
16. **Keep the least data.** Learning history, ratings, memory states and private notes never leave the phone
    ([0002](decisions/0002-learning-history-stays-on-the-device.md)). Usage statistics are daily counts with no card
    or text ([0011](decisions/0011-usage-statistics.md)).

## 5. Offline first

17. **The first card needs no network.** No request, sign-in check or update check before the first card renders.
    Network work starts after it ([architecture](architecture/README.md#on-the-phone)).
18. **Every write survives.** A rating is one IndexedDB transaction; Undo always works; a failed save says so
    instead of pretending it worked. Updates apply only after every object is verified, and only at a navigation.

## 6. Performance

19. **Meet the budgets.** First card within 500 ms of a warm launch, a rating saved within 50 ms, at least 99% of
    frames on time, entry JavaScript and CSS within 150 KB gzip ([quality bar](product/requirements.md#quality-bar)).
    A pull request that raises a budget says why.
20. **Animate the compositor only.** Motion writes `transform`, `opacity` and CSS variables. No layout or style reads
    inside a frame, no animated `width`, `height`, `top` or `margin`. Why: that is what keeps a swipe at 60 frames a
    second, or 120 on a fast screen, on a mid-range phone.
21. **Do the rest later.** Work not needed for the current screen waits for idle time (`whenIdle` in `lib/idle.ts`)
    or the next screen. Measure motion with `lib/frames.ts` and `npm run test:perf`.

## 7. Design and UX

22. **The mockups decide.** Layout, hierarchy and wording follow `design/mockups/` (Day) and `design/rendered/night/`
    ([0003](decisions/0003-mockups-are-the-visual-authority.md)). Check `design/rendered/compare/` after a UI change.
23. **Tokens only.** Colours, radii, tap sizes, durations and easing come from `tokens.css`. A raw hex value, pixel
    size or millisecond count in a component is a bug, except brand marks drawn in their own colours (Google's logo).
24. **Reuse the pieces.** Sheets, toasts, toggles, segmented controls, the top bar and icons already exist in
    `components/`. A new screen is built from them. Why: the app feels like one app when its parts are the same parts.
25. **Every gesture has a button and a key.** Swipes go through the swipe layout (`lib/gestures.ts`), never a
    hard-coded direction, and each one has an equivalent in the Review sheet and on the keyboard.
26. **Same word, four languages.** All copy lives in `strings.ts` in English, Brazilian Portuguese, Spanish and
    French, and a term means the same thing on every screen.

## 8. Accessibility

27. **WCAG 2.2 AA, Day and Night.** axe-core passes on every screen, sheet and guide. Touch targets are at least
    44 pt (`var(--tap)`). Screens work at 320 pt wide and with 130% text.
28. **Reduce Motion is respected.** Every animation has a still or a short fade when Reduce Motion is on. Tokenised
    durations already collapse; motion written in script must check it.
29. **Everything works without a finger.** Every control has a label a screen reader can read, a visible focus and a
    keyboard path. VoiceOver and TalkBack are part of the real-phone pass.

## 9. Tests

30. **A bug fix starts with a failing test.** Write the test, watch it fail, then fix. Its name ends with the next
    `(Rn)` from [`quality/regressions.md`](quality/regressions.md); browser tests carry `@regression`. Never delete
    or weaken a regression test to make a change pass.
31. **New behaviour brings its test.** A unit test for logic, a browser test for a journey. Browser tests run in
    Chrome and Safari and are named for what a person sees.
32. **Say what ran.** A pull request lists the commands run and what they showed, and names what was not run (a real
    iPhone, a real Android phone).

## 10. How changes land

33. **Every decision gets a record.** A choice that sets or changes direction gets a short decision record in
    plain language: what was decided, why, and what it costs ([decisions](decisions/README.md)). Numbers are settled
    at merge time.
34. **Only green pull requests merge.** Work on a branch, open a pull request with the template filled in, and merge
    only when every check is green on its latest commit, Safari included
    ([0016](decisions/0016-repository-ci-and-no-regressions.md)). Nobody pushes to `main`.
35. **Free tiers only.** No service, plan or tool that costs money. A paid option needs a decision first. When a
    free limit is reached, Fluent stops for the day rather than sending a bill
    ([0019](decisions/0019-cost-ceiling.md)).
36. **Write plainly.** Copy, docs, commit messages and decision records are short and plain. No filler, no em
    dashes.

## Before you open a pull request

- [ ] I searched for existing code before writing new code, and nothing is now written twice.
- [ ] New names use the product's words and the naming table.
- [ ] No raw colours, sizes or durations; motion is `transform` and `opacity`; Reduce Motion is handled.
- [ ] Copy is in all four languages.
- [ ] Inputs are checked on the server; no learning history leaves the phone.
- [ ] Tests: a failing test first for a bug, a test for new behaviour; I ran `npm run format`, `check`,
      `check:unused`, `npm test`, and for UI `test:browser` and `render:screens`.
- [ ] Any new decision has a record.
