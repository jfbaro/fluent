# 0592 A download that goes silent is given up

**Accepted** on 23 December 2026. Amends [0055](0055-updates-reach-an-app-left-open.md) and
[0106](0106-no-phone-stays-behind-in-silence.md), and extends to every download the limit Admin's Catalog got for R589.

On a weak signal a download can stop without failing: the connection stays open and nothing more arrives. The four
tries and the pauses between them only start after a failure, so they never started. Someone opening Fluent for the
first time saw the logo and nothing else, still so after 100 seconds, with no message and no button. An update stopped
in the same way until the phone ended the service worker.

`whileHeard` (`packages/shared/src/silence.ts`) gives a download up once it has gone silent. The limit is on the silence
and not on the whole download: a slow one that keeps arriving is never cut off. How long depends on whether someone waits:

- **Someone does** (a first open, the card on screen): 15 seconds, counted from the last arrival for any download that
  someone waits for. A slow connection brings them one behind another, so a small file behind the catalog is not silent.
- **Nobody does** (an update, the library, the next cards): a minute. These go after the card on screen
  ([0073](0073-getting-the-most-from-http3.md)), so on a weak connection they may only be waiting for their turn.
- A minute of its own silence ends any download, so one stuck file never keeps its place for as long as others arrive.

A background file that someone starts to wait for has the shorter limit from then on. These use it:

- The service worker, for every file, pack and page it downloads to keep, and for a file of the app it does not know.
  Its look for a new version had 15 seconds in all and now follows the same rule: someone waits for a first
  installation, nobody for an update.
- The learner page, only when no service worker controls it, as in the browser inside another app. A launch from the
  phone's own copy sets no timer.
- Admin, for the files of the published release.

**How long someone waits.** A first open says the library did not arrive 15 seconds after the last byte, and Try again
asks at once. A file someone is waiting for is not tried four times when it goes silent, because that would be more than
a minute of waiting. On an installed phone such a file is asked for once more on its way to the page, so the worst case
there is 30 seconds. The first card never waits for any of this. A download nobody is waiting for, such as an update
or the library, keeps its four tries. If all four go silent, the installed version stays and the next look goes on
from the files that did arrive.

**What it leaves out.** A recording played while it downloads has the player's own handling. The first page and its
scripts, before Fluent runs, have the browser's limits.

**Cost.** 0.2 KB more in the service worker (its limit goes from 12.2 to 12.5 KB gzipped), read once per version and
never before the first card. Nothing is sent or read more on the server.
