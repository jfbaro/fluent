# What keeps Fluent fast, light and cheap

Each row is an improvement that must stay, and the check that fails when it goes
([0580](../decisions/0580-each-optimisation-names-its-check.md)). The decision says why it was made and what it
measured. [Fluent as a PWA](../architecture/pwa.md) explains how they work together, and the
[platform register](platform-optimisations.md) holds the workarounds for one browser, with the date to look again.

**Kept by** names a test by its file and title, a budget in [`budgets.json`](../../tools/quality/budgets.json)
(`size:`) or an action in [`action-budgets.json`](../../tools/quality/action-budgets.json) (`cost:`, checked by Full).
A unit test checks on every pull request that each of them exists. To change a row, show that its check still fails
without the improvement. To remove one, supersede its decision.

## Opening the app

| What stays | Decision | Kept by |
| --- | --- | --- |
| Only Study's code loads at launch; every other section loads when it is opened | [0455](../decisions/0455-smaller-launch.md) | `tools/release/learner-scripts.test.mjs` › keeps deferred screens off the launch path and independent of the launcher<br>`size:` learner launch scripts |
| Only the interface language in use loads | [0083](../decisions/0083-only-the-interface-language-at-launch.md) | `size:` learner launch scripts |
| The phone gets the one scheduling model it uses, FSRS-6, out of the library's six | [0585](../decisions/0585-one-scheduling-model-on-the-phone.md) | `tests/properties/scheduler-library.test.ts` › gives any history the schedule of the library’s own FSRS-6 scheduler (C-STUDY-11)<br>`size:` learner launch scripts |
| Labels, class names and constants are written short in the build, and the styles are one file | [0192](../decisions/0192-compact-release.md), [0463](../decisions/0463-compact-labels.md) | `tools/quality/compact-build.test.mjs` › the compact files restore every label<br>`size:` learner scripts<br>`size:` learner styles |
| Admin carries only the language it opens in and the design tokens it reads | [0587](../decisions/0587-admin-carries-only-what-it-shows.md) | `tools/quality/compact-build.test.mjs` › Admin ships its own words in one language<br>`tools/quality/compact-build.test.mjs` › Admin’s styles leave out the learner’s tokens<br>`size:` admin scripts<br>`size:` admin styles |
| A section's code is fetched once and warmed on touch, and its first read of the phone starts with it | [0455](../decisions/0455-smaller-launch.md) | `apps/learner/src/lib/load-once.test.ts` › loads once and gives the same promise every time<br>`apps/learner/src/lib/tab-read.test.ts` › hands off one pending read<br>`apps/learner/src/screens/section-code.test.ts` › only warms code on pointer down |
| Work that can wait runs when the phone is idle, after the first card | [0455](../decisions/0455-smaller-launch.md) | `apps/learner/src/lib/platform/idle.test.ts` › leaves the work to the browser’s idle moment |
| A launch, a round and every section open without one request | [0203](../decisions/0203-action-costs.md) | `cost:` offline relaunch and study<br>`cost:` open Study<br>`cost:` open Library<br>`cost:` open Listen<br>`cost:` open Progress<br>`cost:` open Settings |

## Downloading

| What stays | Decision | Kept by |
| --- | --- | --- |
| Six downloads at once, never more than four in the background, so the card on screen never waits | [0073](../decisions/0073-getting-the-most-from-http3.md) | `tools/quality/service-worker.test.mjs` › takes a release four files at a time and keeps two places for the card on screen<br>`tools/quality/service-worker.test.mjs` › gives a background place back when the card on screen asks for a file already on its way |
| The card on screen goes first, the update last | [0073](../decisions/0073-getting-the-most-from-http3.md) | `tools/quality/service-worker.test.mjs` › sends the card on screen first and the update last |
| No file is asked for twice, nor one the browser already holds | [0306](../decisions/0306-learner-page-at-the-edge.md) | `tools/quality/service-worker.test.mjs` › asks for a file once, however many ask for it<br>`tools/quality/service-worker.test.mjs` › uses a held copy of an app file |
| An update downloads only what changed | [0039](../decisions/0039-immutable-releases.md) | `tests/browser/updates.spec.ts` › a new release downloads only what changed |
| The app looks for a new release at most once a minute | [0055](../decisions/0055-updates-reach-an-app-left-open.md) | `tools/quality/service-worker.test.mjs` › asks the site at most once a minute |
| The library comes in packs, sixteen at once, and never takes Study's places | [0351](../decisions/0351-library-packs.md), [0303](../decisions/0303-library-download.md) | `tools/quality/service-worker.test.mjs` › asks for sixteen packs at once and leaves the study places free<br>`packages/shared/src/library-packs.test.ts` › asks only for the clips a phone lacks, one range per run of neighbours |
| Loose recordings come in a window that widens to 128 and narrows when the network slows | [0350](../decisions/0350-library-window.md) | `apps/learner/src/lib/library-transfer.test.ts` › starts small, widens on fast replies and narrows on slow replies<br>`apps/learner/src/lib/library-transfer.test.ts` › starts the next file as soon as one ends |
| Smart download prepares 200 cards, one card at a time | [0226](../decisions/0226-smart-study-day.md) | `apps/learner/src/lib/smart-download.test.ts` › bounds a long plan at 200 ordered cards with three clips each |
| Progress of a download reaches the screen a few times a second, not once a file | [0580](../decisions/0580-each-optimisation-names-its-check.md) | `tools/quality/service-worker.test.mjs` › tells the page how far it is a few times a second |

## Moving

| What stays | Decision | Kept by |
| --- | --- | --- |
| A drag writes once a frame, on the compositor | [0470](../decisions/0470-the-card-moves-itself-and-comes-up-from-the-stack.md) | `apps/learner/src/lib/study/swipe-return.test.ts` › clears the armed label before reversing a declined %s<br>`tests/perf/frame-timing.mjs` |
| The swipe back from the edge reads the width once, when it starts | [0012](../decisions/0012-gestures.md) | `tests/browser/gestures.spec.ts` › a drag from the left edge pulls the screen back like a native app |
| Every scroll area has its own layer | [0560](../decisions/0560-scroll-areas-keep-their-own-layer.md) | `tests/browser/layout.spec.ts` › every scroll area keeps its own layer |
| A change inside a screen or a Library row leaves the rest of the page alone | [0580](../decisions/0580-each-optimisation-names-its-check.md) | `tests/browser/layout.spec.ts` › a change inside a screen or a Library row |
| The copy of a card that leaves is not measured again | [0560](../decisions/0560-scroll-areas-keep-their-own-layer.md) | `tests/browser/gestures.spec.ts` › the still copy of a card that leaves is not measured again |
| Library draws only the rows near the screen and remembers how tall each one was | [0103](../decisions/0103-library-rows-show-whole-names-and-meanings.md), [0291](../decisions/0291-library-row-flow.md) | `apps/learner/src/lib/library/row-heights.test.ts` › places each row under the ones above it, measured or estimated |
| A list measures its words together, once, before they are drawn | [0322](../decisions/0322-measure-list-words-once.md) | `tests/browser/library.spec.ts` › opening Library measures ordinary names and meanings together before paint (R338) |

## Sound

| What stays | Decision | Kept by |
| --- | --- | --- |
| Listen's first block is short, so the first sound comes soon | [0128](../decisions/0128-listen-starts-sooner-and-says-how-long-it-took.md) | `tests/browser/listen.spec.ts` › the first recording holds one expression, so its sound comes soon |
| The first tap anywhere lets the phone play by itself | [0129](../decisions/0129-the-first-tap-anywhere-lets-the-phone-play-by-itself.md) | `tests/browser/audio.spec.ts` › the first tap anywhere in the app |

## On the server

| What stays | Decision | Kept by |
| --- | --- | --- |
| The learner page is kept at the edge, one copy per language, and purged twice at a publication | [0306](../decisions/0306-learner-page-at-the-edge.md) | `worker/src/release/learner-page.test.ts` › keeps one copy per language and address<br>`worker/src/release/learner-page.test.ts` › shows a new generation at once after a commit |
| A phone that already has the page or a file gets 304, also behind Cloudflare's weak tags, and the page costs no read | [0073](../decisions/0073-getting-the-most-from-http3.md), [0306](../decisions/0306-learner-page-at-the-edge.md), [0583](../decisions/0583-a-later-launch-downloads-nothing.md) | `worker/src/release/objects.test.ts` › the learner page and a code file answer 304 to the weakened ETag Cloudflare handed out (R71)<br>`worker/src/release/objects.test.ts` › the learner page a phone already has: 304 with no read at all<br>`tests/perf/network.mjs` |
| The service worker's script answers 304 while it is unchanged, and is never used unchecked | [0306](../decisions/0306-learner-page-at-the-edge.md) | `tools/quality/headers.mjs` |
| A whole file is one read of R2, and nothing served writes to it | [0019](../decisions/0019-cost-ceiling.md), [0073](../decisions/0073-getting-the-most-from-http3.md) | `worker/src/release/objects.test.ts` › the learner page: one read, no writes<br>`cost:` first sign-in and offline install<br>`cost:` play audio |
| Files named by their bytes are shared at the edge and skip the Worker | [0238](../decisions/0238-immutable-edge.md) | `worker/src/http.test.ts` › only public immutable files may bypass the Worker on a second request<br>`tools/release/sites.test.mjs` › puts the same cache and bundle settings in a new or an older site file |
| A signed pass of five minutes saves a session check for each recording | [0239](../decisions/0239-clip-pass.md) | `worker/src/release/objects.test.ts` › keeps the device pass short and checks it before sharing a whole clip |
| The newest release is read from D1 at most once in two seconds | [0306](../decisions/0306-learner-page-at-the-edge.md) | `worker/src/release/publication.test.ts` › asks D1 for the newest release at most once in two seconds |
| The Worker is minified, leaves out certificates and starts the passkey library only for a passkey | [0531](../decisions/0531-the-worker-is-minified.md), [0536](../decisions/0536-the-worker-leaves-certificates-out.md) | `tools/release/sites.test.mjs` › develops and tests on the bundle that ships<br>`tools/quality/worker-fetch.test.mjs` › starts the passkey library for a passkey request only<br>`size:` Worker |
| The privacy policy is a file beside the Worker, not text inside it | [0584](../decisions/0584-the-privacy-policy-is-a-file.md) | `size:` Worker<br>`worker/src/privacy.test.ts` › selects a fixed policy |
| A sign-in code leaves at once, and one that has to wait its turn leaves seconds later | [0262](../decisions/0262-codes-leave-at-once.md), [0240](../decisions/0240-paced-mail.md) | `tools/quality/worker-fetch.test.mjs` › a sign-in code leaves at once and works when it arrives (R269)<br>`tools/quality/mail.test.mjs` › a code that could not leave at once leaves by itself a moment later |
| Phones spread their statistics over the day, and wait longer when the site is busy | [0480](../decisions/0480-spread-usage-uploads.md) | `apps/learner/src/lib/usage/usage-store.test.ts` › waits for a moment drawn in the session<br>`worker/src/usage/usage-busy.test.ts` › draws the wait between half an hour and two hours |
| A phone's daily statistics stay in the learner's own store, and one trip to D1 brings the sums of up to 500 changes | [0570](../decisions/0570-usage-in-the-learners-store.md) | `tools/quality/daily-queries.test.mjs` › a normal day waits for it three times<br>`tools/quality/usage-in-stores.test.mjs` › brings the reports of 1,200 phones to D1 in three trips |
| A normal day asks D1 three times, and the owner's choices are kept for a minute | [0571](../decisions/0571-a-day-asks-d1-three-times.md) | `tools/quality/daily-queries.test.mjs` › a normal day waits for it three times<br>`worker/src/operations/settings.test.ts` › keeps them for a minute |
| Every reminder that is due leaves in the same minute, many at a time, with one signature for each push service | [0572](../decisions/0572-reminders-every-minute.md) | `tools/quality/reminders.test.mjs` › sends every reminder that is due in one run |
| Saving a round is one request and a handful of rows | [0203](../decisions/0203-action-costs.md) | `cost:` study and save<br>`cost:` reconnect and sync |
| Admin's lists come in pages through an index, and its totals never read phone reports | [0237](../decisions/0237-admin-analytics.md), [0400](../decisions/0400-health-from-day-totals.md), [0401](../decisions/0401-admin-lists-in-pages.md) | `tools/quality/admin-lists.test.mjs` › People pages join into every account<br>`tools/quality/admin-lists.test.mjs` › Blocked reads only the index of blocked accounts<br>`tools/quality/admin-health.test.mjs` › opens without asking one store<br>`tools/quality/admin-analytics.test.mjs` › opens large totals without scanning phone reports<br>`cost:` admin users<br>`cost:` admin health |
| Admin's search for a person looks through one part of the list at a time, and the start of an address answers at once | [0573](../decisions/0573-long-lists-in-slices.md) | `tools/quality/admin-lists.test.mjs` › looks through a part of the list each time<br>`tools/quality/admin-lists.test.mjs` › answers at once for the start of an address |
| The daily cleanup works in small slices, and takes more of the smallest rows in each | [0236](../decisions/0236-daily-cleanup.md), [0573](../decisions/0573-long-lists-in-slices.md) | `tools/quality/cleanup.test.mjs` › works in small transactions<br>`tools/quality/cleanup.test.mjs` › takes ten times as many of the small rows |
