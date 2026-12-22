# Fluent

A phone app for learning the English expressions that make a fluent speaker sound fluent: _tried and true_,
_lose face_, _the 30,000-foot view_. It is a deliberately small product built as a study in how good a
progressive web app can be: installed from the browser, works with no network, feels native on iPhone and Android.

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/design/rendered/night/03-study-question.png"><img src="docs/design/rendered/day/03-study-question.png" width="190" alt="Study: an expression on the front of the card"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/design/rendered/night/05-study-answer.png"><img src="docs/design/rendered/day/05-study-answer.png" width="190" alt="Study: the meaning and an example on the back"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/design/rendered/night/20-listen-player.png"><img src="docs/design/rendered/day/20-listen-player.png" width="190" alt="Listen: hands-free review with time to think"></picture>
  <br>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/design/rendered/night/08-library.png"><img src="docs/design/rendered/day/08-library.png" width="190" alt="Library: every expression, with search and filters"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/design/rendered/night/11-progress.png"><img src="docs/design/rendered/day/11-progress.png" width="190" alt="Progress: estimated recall and daily reviews"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/design/rendered/night/12-settings.png"><img src="docs/design/rendered/day/12-settings.png" width="190" alt="Settings: account, study, voice, downloads and language"></picture>
</p>

## What it does

| | |
| --- | --- |
| **Study** | Read the expression, try to recall it, turn the card, swipe. [FSRS](https://github.com/open-spaced-repetition/ts-fsrs) schedules the next review. |
| **Listen** | The same cards as audio, for the car or a walk: the expression, a pause to think, then the meaning. |
| **Library** | Every expression, searchable, plus your own. |
| **Progress** | How many cards you would recall today and how that changes. |

Each swipe has a button and a key, and the four directions can be remapped:

| Swipe | Does |
| :-: | --- |
| ← | Missed it |
| → | Knew it |
| ↑ | Mastered |
| ↓ | Hide card |

The interface is in English, Brazilian Portuguese, Spanish and French.

## How it is built

```mermaid
flowchart LR
  subgraph Phone
    UI[Svelte 5 app] --> IDB[(IndexedDB)]
    SW[Service worker] --> Files[(Verified release files)]
  end
  SW -->|updates, audio| Edge[Cloudflare edge cache]
  UI -->|sync, after the first card| Worker
  Edge --> Worker[One Cloudflare Worker]
  Worker --> R2[(R2: immutable releases)]
  Worker --> D1[(D1: accounts, usage counts)]
  Worker --> DO[(One SQLite object per account)]
```

What that buys, each with the rule or test that holds it:

- **Offline first.** The installed app opens and studies from the phone's own copy with no network. Nothing waits for
  the network before the first card ([rules 24 and 55](docs/commandments.md#6-offline-first)).
- **Immutable releases.** Every file is named by its hash and cached for a year. Only the page changes, and a
  publication purges it from the edge at once ([0306](docs/decisions/0306-learner-page-at-the-edge.md)). A release
  becomes active only when every file is verified, and only at a navigation.
- **Every update is rehearsed.** Before a release ships, Chrome and Safari install each production generation still
  on phones and update it: offline, cut off halfway, signed in, with history ([rule 57](docs/commandments.md#6-offline-first)).
- **Small and fast.** The learner has one runtime dependency (`ts-fsrs`). Size budgets in
  [`budgets.json`](tools/quality/budgets.json) fail the build; swipes write only `transform` and `opacity`.
- **Private.** Progress lives on the phone and, if the learner keeps it on, in their own account, which only their
  phones can read. Usage statistics are daily counts with no card text.
- **Tested where it runs.** Browser journeys in Chrome and Safari, axe-core on every screen, and a register of
  fixed bugs where each one has a test that keeps it fixed ([regressions](docs/quality/regressions.md)).
- **Free to run.** Cloudflare's free tiers ([0026](docs/decisions/0026-free-tiers-only.md)).

Every PWA technique Fluent uses (install steps per browser, caching by how a file changes, verified updates and
rollback, library packs, HTTP/3 priorities) and every limit the platform sets is in one page:
[Fluent as a progressive web app](docs/architecture/pwa.md).

## Limits

- On iPhone, Safari and the Home Screen app keep separate storage, and nothing runs while the app is closed. Progress
  saved to the account carries over.
- A new phone needs a connection for its first setup. After that, everything works offline.
- Phones only: a wide window shows a notice.
- Some optimisations are measured in emulated Chrome and Safari but not yet on every real phone. The
  [PWA page](docs/architecture/pwa.md#not-yet-seen-on-a-real-phone) lists them.

## Run it

```bash
npm ci
npm run dev -- --owner you@example.com   # http://127.0.0.1:8787, admin at /admin
npm test                                 # unit tests
npm run test:smoke                       # the core journeys, which every pull request runs
```

Sign-in codes print in the terminal. Open the app with a phone-sized window; a wide window shows a notice instead.

| Folder | |
| --- | --- |
| [`apps/learner`](apps/learner) | The phone app and its service worker |
| [`apps/admin`](apps/admin) | Catalog, accounts and health, at `/admin` |
| [`worker`](worker) | The Cloudflare Worker and D1 migrations |
| [`packages/shared`](packages/shared) | Contracts and design tokens used by all three |
| [`docs`](docs/README.md) | [Commandments](docs/commandments.md), [decisions](docs/decisions/README.md), [architecture](docs/architecture/README.md), [design](docs/design/README.md) |

Every change follows the [commandments](docs/commandments.md) and lands through a pull request with green CI
([CONTRIBUTING.md](CONTRIBUTING.md)). Coding agents start at [AGENTS.md](AGENTS.md).

## License

The code is [MIT](LICENSE) ([0122](docs/decisions/0122-fluent-is-open-source.md)). The expression catalog and its texts
in `content/`, the audio recordings, and the Fluent name, icon and brand are not covered: all rights reserved. Files
from others keep their own license, such as the Inter font ([`OFL-Inter.txt`](packages/shared/src/fonts/OFL-Inter.txt)).
