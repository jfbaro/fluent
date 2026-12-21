# Fluent as a progressive web app

What Fluent does to feel like an app on a phone, and where the web platform stops it. Each line points to the
decision or rule that owns it; numbers live there and in [`budgets.json`](../../tools/quality/budgets.json), not here
([rule 65](../commandments.md#12-sustained-performance)). How each piece is built is in the
[architecture](README.md) and the [cache, offline-first and release specification](cache-offline-release-spec.md).
Checked against main on 21 December 2026 ([0420](../decisions/0420-the-pwa-page.md)).

## The life of an install

```mermaid
flowchart LR
  Visit[First visit in the browser] --> Steps[Install steps for this browser]
  Steps --> Home[Opened from the Home Screen]
  Home --> SignIn[Sign in, first setup]
  SignIn --> Ready[Offline ready]
  Ready --> Launch[Every launch: local copy, no network wait]
  Launch -->|After the first card| Check[Look for a release]
  Check -->|Found| Stage[Download only what is missing, verify every byte]
  Stage -->|Next navigation| Launch
  Launch -->|Started twice without saying so| Back[Roll back to the release before]
  Back --> Launch
```

## Install

| What | How | Owner |
| --- | --- | --- |
| Install from the browser | Chrome on Android: its own prompt, taken once and only during a tap. Safari has no prompt: steps that name the button for the learner's Safari version, with an arrow at it. Other Android browsers: steps that say where the menu sits | [0024](../decisions/0024-home-screen-and-reminders.md), [0119](../decisions/0119-harden-add-to-home-screen.md), [0360](../decisions/0360-android-steps-say-where.md) |
| A drawing of the learner's own browser | The steps show the browser's own bar and menu, drawn, loaded only when the sheet opens and only with room and motion allowed | [0361](../decisions/0361-drawn-install-steps.md), [0343](../decisions/0343-install-steps-file-at-first-install.md) |
| Install early | The note appears from the first study screen, because the Home Screen app does not share Safari's storage | [0024](../decisions/0024-home-screen-and-reminders.md) |
| A phone, not a computer | A wide window shows a notice instead of the app; the admin is excluded | [0033](../decisions/0033-phone-only-pwa.md), [0164](../decisions/0164-phone-window.md) |
| The installed app checks itself | `npm run check:pwa` reads the manifest, launch images and the active service worker | [0309](../decisions/0309-check-the-installed-worker.md) |

## Offline first

| What | How | Owner |
| --- | --- | --- |
| The first card needs no network | The service worker answers the launch with the committed page; sign-in and update checks wait until the card is on screen | [Rules 24 and 55](../commandments.md#6-offline-first) |
| Every rating survives | One IndexedDB transaction per rating; Undo always works; a failed write says so | [Rule 25](../commandments.md#6-offline-first) |
| Nothing deletes the learner's data to fix something | No update, rollback or rescue clears IndexedDB; the Worker never sends `Clear-Site-Data` | [Rule 56](../commandments.md#6-offline-first), [0109](../decisions/0109-the-way-out-of-a-bad-release.md) |
| Study without the library | Smart download keeps the next 200 cards' recordings ready when there is room | [0226](../decisions/0226-smart-study-day.md) |
| Progress follows the account | Changes wait on the phone and go in batches when there is a network; switching saving off sends nothing until Save now | [0114](../decisions/0114-progress-is-kept-in-the-learners-account.md), [0115](../decisions/0115-one-rule-for-progress-conflicts.md) |

## Caching

Every address follows one rule by how it can change ([rule 64](../commandments.md#7-performance),
[0306](../decisions/0306-learner-page-at-the-edge.md)).

| Changes when | Addresses | Phone | Cloudflare edge |
| --- | --- | --- | --- |
| Never: named by its bytes | `/assets/`, `/content/`, `/releases/`, `/audio/` | Kept a year, `immutable`; the service worker verifies the digest before it keeps a copy | Shared; recordings stay private |
| A deploy | `/sw.js`, the admin shell | Revalidated every time, 304 when unchanged | Not kept, so a fixed service worker always gets through |
| A publication | `/` and every learner route | Revalidated every time | One copy per language and address, purged by tag at every publication |
| Never shared | API answers, private data | `no-store` | Not kept |

On the phone, verified files live in Cache Storage and each release is a snapshot of pointers, so a release that
reuses a file downloads nothing for it ([0039](../decisions/0039-immutable-releases.md)).

## Updates

| What | How | Owner |
| --- | --- | --- |
| Only verified releases | A new release is staged beside the running one, every required file is checked, and it becomes active only at a navigation | [0039](../decisions/0039-immutable-releases.md) |
| An app left open still updates | It looks again when it comes back to the front or online, and reloads on the study card after five minutes away | [0055](../decisions/0055-updates-reach-an-app-left-open.md) |
| A signed-out phone still updates | Code, manifests and catalog text need no session | [0113](../decisions/0113-releases-need-no-session.md) |
| A way out of a bad release | Two launches that never say they started roll back; a bad service worker is replaced by deploying a fixed one | [0109](../decisions/0109-the-way-out-of-a-bad-release.md) |
| Every release is rehearsed | Before either site takes it, Chrome and Safari update each production generation still on phones: offline, cut off halfway, signed in, with history | [0108](../decisions/0108-every-release-is-rehearsed-on-old-phones.md), [rule 57](../commandments.md#6-offline-first) |
| A small launch | Only Study's code loads at launch. The other sections load when first opened and are kept for offline | [0455](../decisions/0455-smaller-launch.md), [0470](../decisions/0470-the-card-moves-itself-and-comes-up-from-the-stack.md) |
| The catalog arrives prepared | The build prepares the catalog, its translations and the Library order, so the phone parses less | [0461](../decisions/0461-compiled-catalog.md) |
| Small releases | Translations ship as values only, class names are short, and each part has a size limit the build enforces | [0192](../decisions/0192-compact-release.md), [`budgets.json`](../../tools/quality/budgets.json) |

## Library downloads

| What | How | Owner |
| --- | --- | --- |
| Downloads never crowd Study | Six requests at once with priority hints; the card on screen, the next card and updates keep their own slots | [0073](../decisions/0073-getting-the-most-from-http3.md) |
| The whole library in packs | Publishing joins recordings into at most 256 packs by digest; Download library asks for up to 16 at once and, for a pack partly on the phone, only the byte ranges it lacks | [0351](../decisions/0351-library-packs.md) |
| Each recording stays its own file | The phone splits a pack, checks each recording's SHA-256 and stores it at its own address; the pack itself is never kept | [0351](../decisions/0351-library-packs.md) |
| Loose recordings keep moving | A sliding window of up to 128 files, halved when the network slows | [0350](../decisions/0350-library-window.md), [0303](../decisions/0303-library-download.md) |
| Mobile data is the learner's choice | Download library waits for Wi-Fi on a connection the phone reports as mobile data, unless the learner allows it | [Specification](cache-offline-release-spec.md) |

## Network

| What | How | Owner |
| --- | --- | --- |
| One origin | Code, fonts, catalog, recordings and API share one connection; HTTP/3 where Cloudflare offers it | [0073](../decisions/0073-getting-the-most-from-http3.md) |
| 304 really happens | The Worker accepts the weak ETag Cloudflare makes when it compresses | [0073](../decisions/0073-getting-the-most-from-http3.md) (R71) |
| Uploads never arrive together | Phones spread their daily statistics, and a busy site asks them to come back later | [0480](../decisions/0480-spread-usage-uploads.md) |
| One R2 read per file | Whole files are read once and kept at the edge | [0019](../decisions/0019-cost-ceiling.md), [0238](../decisions/0238-immutable-edge.md) |
| Measured, not guessed | `npm run test:network` puts a stand-in Cloudflare edge in front of the local Worker | [0073](../decisions/0073-getting-the-most-from-http3.md) |

## Feeling native

| What | How | Owner |
| --- | --- | --- |
| Swipes on the compositor | The card itself follows the finger, and motion writes only `transform`, `opacity` and CSS variables, at the screen's own rate up to 120 Hz | [Rules 27 and 60](../commandments.md#7-performance), [0295](../decisions/0295-motion-on-both-phones.md), [0470](../decisions/0470-the-card-moves-itself-and-comes-up-from-the-stack.md) |
| Drag from anywhere on the card | A drag that starts on Play or any other button moves the card. The button acts only on a release without a drag | [0464](../decisions/0464-drag-from-card-buttons.md) |
| Words with no recording | The phone's own voice reads them, never an online one | [0457](../decisions/0457-local-pronunciation.md) |
| Back from the edge on iPhone | The installed iOS app has no back gesture, so Fluent draws one | [Platform register](../quality/platform-optimisations.md#existing-input-adaptations) |
| Haptics, sound, lock screen | A haptic tick on iPhone, sound unlocked by the first tap, Listen as one file per block so it plays with the screen locked, with Media Session controls | [0129](../decisions/0129-the-first-tap-anywhere-lets-the-phone-play-by-itself.md), [0051](../decisions/0051-listen-plays-one-recording.md), [0071](../decisions/0071-listen-plays-one-long-playlist.md) |
| Only the language in use | Each interface language loads on its own | [0083](../decisions/0083-only-the-interface-language-at-launch.md) |
| One place asks which browser | Every engine-specific branch lives in `lib/platform/` and is dated in the register with its fallback | [Rules 50, 51 and 62](../commandments.md), [platform register](../quality/platform-optimisations.md) |

## Limits

What the platform or Fluent's own choices do not allow today. Each one is known and accepted, not a bug.

| Limit | Why | Where it is handled |
| --- | --- | --- |
| On iPhone, Safari and the Home Screen app keep separate storage | iOS gives the installed app its own storage | The install note comes early; progress saved to the account follows the learner ([0024](../decisions/0024-home-screen-and-reminders.md), [0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)) |
| The first setup needs a connection | A new phone, or a new address, has nothing to open offline yet | The service worker's own page says so in four languages (`src/sw/offline-page.ts`) |
| Nothing runs while the app is closed on iPhone | iOS has no Background Sync or Periodic Sync | Progress and usage go at the next launch; Download library asks to keep Fluent open ([0011](../decisions/0011-usage-statistics.md), [0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)) |
| A Safari tab can lose its storage | Safari grants persistent storage to installed apps, not tabs | Fluent asks for persistence after launch, and progress saved to the account comes back ([0116](../decisions/0116-faults-reach-admin-health.md), [0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)) |
| iPhone never says it is on mobile data | Safari has no Network Information API, so the mobile data switch cannot hold a download there | An unknown connection does not block a download the learner asked for ([specification](cache-offline-release-spec.md)) |
| Reminders on iPhone need the installed app | Web Push on iOS works only from the Home Screen | Reminders are off until turned on in Settings ([0112](../decisions/0112-reminders-only-when-asked.md)) |
| Sound on iPhone starts only after a tap | WebKit plays media only after a user gesture | The first tap anywhere unlocks it ([0129](../decisions/0129-the-first-tap-anywhere-lets-the-phone-play-by-itself.md)) |
| Google sign-in in the installed iPhone app opens a separate sheet | That sheet does not share the app's cookies | The app collects the sign-in when the sheet returns ([platform register](../quality/platform-optimisations.md#engine-adaptations-in-the-code-19-december-2026)) |
| Each address is a separate app | Storage, cookies and push belong to an origin | The old `workers.dev` address offers a move and never redirects ([0225](../decisions/0225-moved-release.md)); it goes off only after no browser has used it for its quiet days ([0500](../decisions/0500-old-address-goes-off-only-when-quiet.md)) |
| Phones only | The layout and gestures are made for a phone | A wide window gets a notice ([0164](../decisions/0164-phone-window.md)) |
| One release channel | A second channel waits for 1,000 weekly installs | [0018](../decisions/0018-staged-rollout.md) |
| No French recordings yet | The recording run waits for free quota | The French interface works in full |
| Size budgets are nearly full | Every byte at launch counts | A pull request that raises one says why ([rule 26](../commandments.md#7-performance)) |

## Not yet seen on a real phone

Emulated Chrome and Safari run every journey, but these were last measured or never measured on physical phones.
The [performance protocol](../quality/performance-protocol.md#motion-on-phones) says how to check them.

- Library packs and the 128-file window on Android (Jean's iPhone measured the window on 20 December).
- The drawn install steps on each browser, and the final launcher confirmation.
- Frame pacing of swipes at 90 and 120 Hz on Android.
- The round summary, the card that moves itself (0470) and drags that start on a button (0464).
