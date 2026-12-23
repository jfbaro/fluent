/**
 * Releases (cache specification, decision 0004): background discovery, partial downloads, adoption at the
 * next launch, rollback by the owner, and automatic rollback of a release that fails to start twice.
 * Builds and publishes its own variants by changing apps/learner/src/lib/release/build-mark.ts, then restores it.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { fixtureEnv } from '../../tools/audio/audio-folders.mjs';
import { fixtureCatalogEnv } from '../../tools/catalog/catalog-file.mjs';
import {
  BASE,
  ROOT,
  codeCount,
  fakeHumanCheck,
  quietPrompts,
  signIn,
  uniqueEmail,
  comeBackAfter,
  finishSession,
  nextCode,
  offlineReady,
  openTab,
  readLog,
  signOutInApp,
  toCodeSignIn,
  wait,
  workerStatus
} from '../support/fluent.ts';
import { recordedCards, saveMisses } from '../support/listen.ts';
import { expect, test } from './fixtures.ts';
import { historyCount, openPhone, phonePage, workerRecords, type PhoneProject } from '../upgrade/phone.ts';

const MARK_FILE = join(ROOT, 'apps/learner/src/lib/release/build-mark.ts');
const MARK_HEADER = '/** Changes only to prove partial updates in tests/browser/updates.spec.ts. */\n';
const publishToken = () =>
  process.env.FLUENT_PUBLISH_TOKEN ??
  /PUBLISH_TOKEN=(\S+)/.exec(readFileSync(join(ROOT, 'worker/.dev.vars'), 'utf8'))?.[1];

/** Builds the content shards from the given audio manifests: the test recordings unless a test names other ones */
function buildContent(manifests = fixtureEnv(ROOT).FLUENT_AUDIO_MANIFESTS): void {
  execFileSync('node', ['tools/catalog/build-content.mjs'], {
    cwd: ROOT,
    env: { ...process.env, ...fixtureEnv(ROOT), ...fixtureCatalogEnv(ROOT), FLUENT_AUDIO_MANIFESTS: manifests },
    stdio: 'ignore'
  });
}

// Rewriting the running Worker's static assets can cut off a phone request mid-response (0299).
function assembleLearner(): void {
  execFileSync('node', ['tools/release/assemble-release.mjs', '--learner-only'], { cwd: ROOT, stdio: 'ignore' });
}

async function publish(mark: string): Promise<number> {
  writeFileSync(MARK_FILE, `${MARK_HEADER}export const BUILD_MARK = '${mark}';\n`);
  execFileSync('npm', ['run', 'build:learner'], { cwd: ROOT, stdio: 'ignore' });
  assembleLearner();
  // The test recordings the local Worker was started with (--audio-fixtures), not the recorded ones in content/audio
  const out = execFileSync('node', ['tools/release/publish.mjs', '--url', BASE, '--note', `test ${mark}`], {
    cwd: ROOT,
    env: { ...process.env, ...fixtureEnv(ROOT), FLUENT_PUBLISH_TOKEN: publishToken() },
    encoding: 'utf8'
  });
  return Number(/generation (\d+)/.exec(out)?.[1]);
}

/** The service worker finishes before Wrangler necessarily writes the GETs. Read through a later, unique request. */
async function updateRequests(from: number, generation: number): Promise<string[]> {
  const end = `/test-update-complete-${generation}`;
  await fetch(`${BASE}${end}`);
  await expect.poll(() => readLog().slice(from).includes(`GET ${end} `)).toBe(true);
  return readLog()
    .slice(from)
    .split(`GET ${end} `, 1)[0]!
    .split('\n')
    .filter((line) => /GET \/(assets|content|releases|audio)\//.test(line));
}
const publication = (page: Page) =>
  page.evaluate(() => Number(document.querySelector<HTMLMetaElement>('meta[name="fluent-publication"]')!.content));
const checkForUpdate = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ updateReady: boolean; updateWaitsFor?: string | null }>((resolve) => {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => resolve(e.data.status);
        navigator.serviceWorker.controller!.postMessage({ type: 'check-update', protocol: 1 }, [ch.port2]);
      })
  );
/** Makes the installed app take a published generation: discover it, stage it, open again */
async function adopt(page: Page, generation: number): Promise<void> {
  await offlineReady(page);
  await checkForUpdate(page);
  await expect
    .poll(
      async () => {
        const s = await workerStatus(page);
        return s.updateReady || s.activeGeneration === generation;
      },
      { timeout: 20_000 }
    )
    .toBe(true);
  await page.reload();
  await page.waitForSelector('article.card');
  expect(await publication(page)).toBe(generation);
  await wait(1500); // the release confirms it started
}

/** Waits until the service worker has a new release staged and verified, ready for the next launch */
const updateReady = (page: Page) =>
  expect.poll(async () => (await workerStatus(page)).updateReady, { timeout: 20_000 }).toBe(true);

const scripts = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLScriptElement>('script[src]')].map((s) => new URL(s.src).pathname)
  );

test.describe.configure({ mode: 'serial', timeout: 300_000 });

test.afterAll(() => {
  writeFileSync(MARK_FILE, `${MARK_HEADER}export const BUILD_MARK = 'release';\n`);
  buildContent();
});

test('assembling a learner update leaves the running Worker alone (R300)', { tag: '@regression' }, () => {
  const assetTime = () => statSync(join(ROOT, 'build/worker-assets/robots.txt'), { bigint: true }).mtimeNs;
  const before = assetTime();
  assembleLearner();
  expect(assetTime()).toBe(before);
});

test(
  'a new release downloads only what changed, waits for the next launch, and works offline @smoke (R215)',
  { tag: ['@regression', '@C-UPDATES-03'] },
  async ({ learner: { page }, context }) => {
    const genA = await publish('A');
    await adopt(page, genA);

    const before = readLog().length;
    // A previous browser may have stopped before rolling back. Its B must never be a cache hit in this run.
    const genB = await publish(`B-${genA}`);
    await checkForUpdate(page);
    await updateReady(page);
    const fetched = await updateRequests(before, genB);
    expect(
      fetched.filter((l) => l.includes('/content/')),
      'content shards are reused'
    ).toHaveLength(0);
    const assets = fetched.filter((l) => l.includes('/assets/'));
    // A change to shared app state also changes the files that import it (0455), the fault report module that loads at
    // the first fault among them (0481).
    expect(assets.length).toBeGreaterThanOrEqual(1);
    expect(assets.length).toBeLessThanOrEqual(12);
    expect(
      assets.filter((l) => /vendor-|\.css|\.woff2|icon/.test(l)),
      'unchanged files are reused'
    ).toEqual([]);
    expect(await publication(page), 'the running page stays on its release').toBe(genA);

    await page.reload();
    await page.waitForSelector('article.card');
    expect(await publication(page)).toBe(genB);
    await wait(1500);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('article.card .hero')).toBeVisible();
    await context.setOffline(false);

    // The owner rolls back by republishing A's content as a newer generation.
    const genC = await publish('A');
    expect(genC).toBeGreaterThan(genB);
    await checkForUpdate(page);
    await wait(2000);
    await page.reload();
    await page.waitForSelector('article.card');
    expect(await publication(page)).toBe(genC);
  }
);

test('a release that fails to start twice rolls back by itself @C-UPDATES-05', async ({
  learner: { page },
  context,
  consoleErrors
}) => {
  const genA = await publish('A2');
  await adopt(page, genA);
  const scriptsOfA = new Set(await scripts(page));

  const genB = await publish('B2');
  await checkForUpdate(page);
  await updateReady(page);

  // Damage B on this phone before it ever starts: its own code disappears from the verified cache, and the
  // phone goes offline, so B cannot start and never confirms it did.
  const onlyB = await page.evaluate(
    async ({ generation, keep }) => {
      const html = await caches.open('fluent-html-v1');
      let doc = '';
      for (const req of await html.keys()) {
        const res = await html.match(req);
        if (res?.headers.get('X-Fluent-Publication') === String(generation)) doc = await res.text();
      }
      const paths = [...doc.matchAll(/<script[^>]+src="([^"]+)"/g)]
        .map((m) => new URL(m[1]!, location.origin).pathname)
        .filter((p) => !keep.includes(p));
      const assets = await caches.open('fluent-assets-v1');
      for (const req of await assets.keys()) if (paths.includes(new URL(req.url).pathname)) await assets.delete(req);
      return paths;
    },
    { generation: genB, keep: [...scriptsOfA] }
  );
  expect(onlyB.length).toBeGreaterThan(0);
  await context.setOffline(true);
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.reload();
    await wait(2500);
  }
  await page.reload();
  await expect(page.locator('article.card .hero')).toBeVisible({ timeout: 15_000 });
  expect(await publication(page)).toBe(genA);
  await context.setOffline(false);
  // Back online, the release that failed to start stays refused: only a cut-off download is taken afresh (R113)
  await checkForUpdate(page);
  await page.reload();
  await expect(page.locator('article.card .hero')).toBeVisible({ timeout: 15_000 });
  expect(await publication(page)).toBe(genA);
  // B's missing code fails to load on purpose. Chrome reports it as a network error (expected by the fixture);
  // Safari words it differently and names the script.
  const damaged = (e: string) =>
    e.includes('FetchEvent.respondWith received an error: TypeError: Load failed') ||
    onlyB.some((path) => e === `Cannot load ${new URL(path, page.url()).href}.`);
  consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !damaged(e)));
});

test(
  'a new release that could not be read in full is tried again at the next check, not refused for good (R51)',
  { tag: ['@regression', '@C-UPDATES-04'] },
  async ({ networkPage: page, network }) => {
    const genA = await publish('A3');
    await adopt(page, genA);
    // The new release has to fetch its list of recordings again, and that first try fails, as on a dropped connection.
    const audioIndex = await page.evaluate(async () => {
      const url = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
      const index = ((await (await fetch(url)).json()) as { content: { audioIndex: string } }).content.audioIndex;
      await (await caches.open('fluent-assets-v1')).delete(index);
      return index;
    });
    let failures = 0;
    network.interrupt = (path) => {
      if (path !== audioIndex) return 0;
      failures++;
      return 503;
    };
    const genB = await publish('B3');
    await checkForUpdate(page);
    expect(failures).toBeGreaterThan(0);
    network.interrupt = () => 0;
    await checkForUpdate(page);
    await updateReady(page);
    await page.reload();
    await page.waitForSelector('article.card');
    expect(await publication(page)).toBe(genB);
  }
);

test(
  'an app left open finds a new release when it comes back, and opens it on the study card after five minutes away (R52)',
  { tag: ['@regression', '@C-UPDATES-07'] },
  async ({ learner: { page } }) => {
    const genA = await publish('A4');
    await adopt(page, genA);
    const lookedAt = Date.now();
    const genB = await publish('B4');
    // The service worker looks at most once a minute; coming back from another app is usually longer than that.
    await wait(lookedAt + 61_000 - Date.now());
    await comeBackAfter(page, 60_000);
    await updateReady(page);
    // Back after a minute: the learner may be in the middle of something, so the page stays as it is.
    await comeBackAfter(page, 60_000);
    await wait(2000);
    expect(await publication(page)).toBe(genA);
    // Back after five minutes, as a new session: the study card opens the new release.
    const loaded = page.waitForEvent('load');
    await comeBackAfter(page, 5 * 60_000);
    await loaded;
    await page.waitForSelector('article.card');
    expect(await publication(page)).toBe(genB);
  }
);

test(
  'a new release opened while signed out is kept, not rolled back as if it had failed to start (R53)',
  { tag: ['@regression', '@C-UPDATES-07'] },
  async ({ learner: { page } }) => {
    const genA = await publish('A5');
    await adopt(page, genA);
    const genB = await publish('B5');
    await checkForUpdate(page);
    await updateReady(page);
    await signOutInApp(page);
    // Opening Fluent three times on Sign in: the new release starts every time.
    for (let open = 0; open < 3; open++) {
      await page.reload();
      await page.locator('button.google').waitFor();
      await wait(1500); // the release confirms it started
    }
    expect(await publication(page)).toBe(genB);
  }
);

test(
  'a release an older service worker refused because its download was cut off is taken all the same (R113)',
  { tag: ['@regression', '@C-UPDATES-04'] },
  async ({ learner: { page } }) => {
    const genA = await publish('A9');
    await adopt(page, genA);
    const genB = await publish('B9');
    await checkForUpdate(page);
    await updateReady(page);
    // What a worker from before decision 0055 (generation 3) left when the connection dropped while it read the new
    // release: the release marked refused, though it never started. The worker of today reads the same records.
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open('fluent-release');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const done = (tx: IDBTransaction) =>
        new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      const control = await new Promise<{ candidate: string }>((resolve) => {
        const get = db.transaction('kv').objectStore('kv').get('control');
        get.onsuccess = () => resolve(get.result);
      });
      const releases = db.transaction('releases', 'readwrite');
      const store = releases.objectStore('releases');
      const get = store.get(control.candidate);
      get.onsuccess = () => store.put({ ...get.result, state: 'quarantined', bootAttempts: 0 });
      await done(releases);
      db.close();
    });
    expect((await workerStatus(page)).updateReady).toBe(false);
    await checkForUpdate(page);
    await updateReady(page);
    await page.reload();
    await page.waitForSelector('article.card');
    expect(await publication(page)).toBe(genB);
  }
);

test('someone who has not signed in downloads no release, and signing in sets the app up for offline (0113)', async ({
  page
}) => {
  // The Worker serves releases without a session, so the service worker itself waits for the signed-in app to ask
  await page.goto(`${BASE}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await wait(5000);
  expect(await workerRecords(page)).toEqual({ active: null, candidate: null });
  const kept = await page.evaluate(async () =>
    (await caches.has('fluent-assets-v1'))
      ? (await (await caches.open('fluent-assets-v1')).keys()).map((r) => new URL(r.url).pathname)
      : []
  );
  expect(kept.filter((path) => /^\/(releases|content)\//.test(path))).toEqual([]);
  await signIn(page, uniqueEmail('visitor'));
  await offlineReady(page);
});

/** An answer that never comes, as on a signal too weak to carry it */
const silence = () => new Promise<number>(() => undefined);

// The browser inside another app, where a friend's link often opens, has no service worker
for (const [where, serviceWorkers] of [
  ['in a browser', 'allow'],
  ['inside another app', 'block']
] as const)
  test.describe(() => {
    test.use({ serviceWorkers });
    test(
      `${where}, someone new hears soon that the library did not arrive, and Try again opens the first card (R598)`,
      { tag: '@regression' },
      async ({ page, network, consoleErrors }) => {
        let askedAt = 0;
        network.interrupt = (path) => {
          if (!path.startsWith('/content/catalog.')) return 0;
          askedAt ||= Date.now();
          return silence();
        };
        // The card this waits for comes only after Try again
        const signedIn = signIn(page, uniqueEmail('weak signal'), undefined, { origin: network.origin }).catch(
          () => null
        );
        await expect(
          page.getByText('Fluent couldn’t load your library. Check your connection and try again.')
        ).toBeVisible({ timeout: 60_000 });
        expect(Date.now() - askedAt, 'one silence, not one for every try').toBeLessThan(20_000);
        network.interrupt = () => 0;
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(page.locator('article.card')).toBeVisible();
        await signedIn;
        consoleErrors.splice(
          0,
          consoleErrors.length,
          ...consoleErrors.filter((e) => !/boot failed|Failed to load|AbortError|\/content\/catalog\./.test(e))
        );
      }
    );
  });

test(
  'an update whose download goes silent is asked for again by itself, while the installed release opens and keeps every answer',
  { tag: '@C-UPDATES-04' },
  async ({ networkPage: page, network }) => {
    test.setTimeout(150_000); // A file that nobody waits for is given up after a minute (0592)
    const genA = await publish('A598');
    await adopt(page, genA);
    await page.keyboard.press('2');
    await expect.poll(() => historyCount(page)).toBe(1);

    const genB = await publish(`silent-${genA}`);
    let silent = '';
    network.interrupt = (path) => {
      if (silent || !path.startsWith('/assets/')) return 0;
      silent = path;
      return silence();
    };
    void checkForUpdate(page).catch(() => undefined);
    await expect.poll(() => silent).not.toBe('');
    await page.reload();
    await expect(page.locator('article.card')).toBeVisible();
    expect(await publication(page), 'the release in use opens').toBe(genA);
    expect(await historyCount(page)).toBe(1);

    await expect.poll(async () => (await workerStatus(page)).updateReady, { timeout: 80_000 }).toBe(true);
    await page.reload();
    await expect(page.locator('article.card')).toBeVisible();
    expect(await publication(page)).toBe(genB);
    expect(await historyCount(page), 'the answer given before the update').toBe(1);
  }
);

/** Makes the once-a-day sign-in check due now, as it is on a phone whose cookie ran out months after the last one */
const signInCheckDue = (page: Page) =>
  page.evaluate(async () => {
    const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('fluent-user-'))!.name!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(name);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put(Date.now() - 2 * 24 * 60 * 60_000, 'signInCheckedAt');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });

test(
  'a phone whose session ended keeps studying, still takes every new release, and asks to sign in again (R108)',
  { tag: ['@regression', '@C-SYNC-05', '@C-UPDATES-07'] },
  async ({ learner: { page, email }, context }) => {
    const genA = await publish('A6');
    await adopt(page, genA);
    // The browser no longer sends a session: its cookie ran out (180 days after sign-in before decision 0106), or the
    // session ended on the server. Study needs no network, so nothing on screen changes. The new release still comes:
    // a page from before 0106 has no way to ask for a sign-in, so a release that needed one would never reach it (R112).
    await context.clearCookies();
    const genB = await publish('B6');
    const found = await checkForUpdate(page);
    expect(found.updateWaitsFor ?? null).not.toBe('sign-in');
    await updateReady(page);
    await page.reload();
    await page.waitForSelector('article.card');
    expect(await publication(page)).toBe(genB);
    await wait(1500); // the release confirms it started

    // The first launch a day after the last check asks the Worker, which says the session has ended
    await signInCheckDue(page);
    await page.reload();
    await page.waitForSelector('article.card');

    // All done offers Sign in; Back from Sign in returns to study as it was
    await finishSession(page);
    const offer = page.locator('.offer', { hasText: 'Sign in again' });
    await expect(offer).toBeVisible({ timeout: 15_000 });
    await offer.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL('**/sign-in');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(offer).toBeVisible();

    // Signing in again with the same address keeps the progress, on the release it has
    await offer.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL('**/sign-in');
    await toCodeSignIn(page);
    await expect(page.locator('#email')).toHaveValue(email);
    const seen = codeCount(email);
    await page.click('button[type=submit]');
    await page.locator('.hidden-input').fill(await nextCode(email, seen));
    await expect(page.getByText('All done for today')).toBeVisible({ timeout: 20_000 });
    await expect(offer).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('All done for today')).toBeVisible();
    expect(await publication(page)).toBe(genB);
  }
);

test(
  'Check for updates says a new release waits for a sign-in when the Worker refuses it (R375)',
  { tag: ['@regression', '@C-UPDATES-10'] },
  async ({ networkPage: page, network }) => {
    const genA = await publish('A7');
    await adopt(page, genA);
    let refusedManifest = false;
    network.interrupt = (path) => {
      if (!path.startsWith('/releases/')) return 0;
      refusedManifest = true;
      return 401;
    };
    // Like R215, the manifest must be new even when a previous run ended on this build (R375).
    await publish(`refused-${genA}`);
    const refused = await checkForUpdate(page);
    expect(refusedManifest, 'the new manifest reached the simulated refusal').toBe(true);
    expect(refused.updateReady).toBe(false);
    expect(refused.updateWaitsFor).toBe('sign-in');

    // Check for updates says what the new release waits for, never that Fluent is up to date
    await page.goto(`${network.origin}/settings/about`);
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.locator('.screen [role="status"]')).toContainText('Sign in again to get it.', {
      timeout: 60_000
    });
    // A long message leaves the sign-in button on one line
    const lines = await page.locator('.screen [role="status"] button').evaluate((button) => {
      const range = document.createRange();
      range.selectNodeContents(button);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    expect(lines).toBe(1);

    network.interrupt = () => 0;
    await checkForUpdate(page);
    await updateReady(page);
  }
);

test(
  'a phone out of space says so when it checks for updates, and takes the release once there is room (R110)',
  { tag: ['@regression', '@C-UPDATES-08'] },
  async ({ learner: { page }, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chrome lets a test set how much a site may store (checked 2026-12-22)');
    const genA = await publish('A7');
    await adopt(page, genA);
    const origin = new URL(BASE).origin;
    const cdp = await context.newCDPSession(page);
    // The phone is full: Fluent may store only a little more than it already does
    const used = await page.evaluate(async () => (await navigator.storage.estimate()).usage ?? 0);
    await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: used + 1000 });
    const genB = await publish(`space-${genA}`);
    expect((await checkForUpdate(page)).updateWaitsFor).toBe('space');

    await page.goto(`${BASE}/settings/about`);
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.locator('.screen [role="status"]')).toContainText('this phone is full', { timeout: 60_000 });
    expect(await publication(page)).toBe(genA);

    // Room again: the next check takes the release, as it does after the learner frees some space
    await cdp.send('Storage.overrideQuotaForOrigin', { origin });
    await checkForUpdate(page);
    await updateReady(page);
    await page.goto(`${BASE}/`);
    await page.waitForSelector('article.card');
    expect(await publication(page)).toBe(genB);
  }
);

test('with the page unable to run any code, the browser alone installs a repaired service worker on the next launch, and the learner keeps everything (escape hatch, 0109) @C-UPDATES-06', async ({
  browserName
}, testInfo) => {
  const project: PhoneProject = browserName === 'webkit' ? 'safari' : 'chrome';
  const profile = mkdtempSync(join(tmpdir(), 'fluent-escape-'));
  const served = join(ROOT, 'build/worker-assets/sw.js');
  const worker = readFileSync(served);
  try {
    let phone = await openPhone(project, profile);
    await fakeHumanCheck(phone);
    await quietPrompts(phone);
    let page = await phonePage(phone);
    await signIn(page, uniqueEmail(testInfo.title));
    await finishSession(page);
    await offlineReady(page);
    const history = await historyCount(page);
    expect(history).toBeGreaterThan(0);
    await phone.close();

    // A repaired worker, as a fix to a broken one would be: it says it took over by asking the Worker for a mark
    const mark = `/rescued-${Date.now().toString(36)}`;
    writeFileSync(
      served,
      `${worker}\nself.addEventListener('activate', (e) => e.waitUntil(fetch('${mark}').catch(() => undefined)));\n`
    );
    // The page's own code cannot run: no registration, no update check, nothing from the release
    phone = await openPhone(project, profile, { javaScriptEnabled: false });
    page = await phonePage(phone);
    const from = readLog().length;
    await page.goto(`${BASE}/`);
    await expect
      .poll(() => readLog().slice(from).includes(`GET ${mark}`), {
        timeout: 30_000,
        message: 'the browser installed the repaired worker by itself'
      })
      .toBe(true);
    await phone.close();

    // The page's code runs again: the app opens with everything the learner had, offline too
    phone = await openPhone(project, profile);
    page = await phonePage(phone);
    await page.goto(`${BASE}/`);
    await page.locator('article.card, h2.state-title').first().waitFor();
    expect(await historyCount(page)).toBe(history);
    await phone.setOffline(true);
    await page.reload();
    await page.locator('article.card, h2.state-title').first().waitFor();
    await phone.close();
  } finally {
    writeFileSync(served, worker);
    rmSync(profile, { recursive: true, force: true });
  }
});

/**
 * A copy of the test recordings' manifests whose English Listen index names one narration line fewer, as a release that
 * retires or re-records a Listen recording would. Every other recording stays the same file.
 */
function listenChanged(): string {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-listen-'));
  const fixtures = fixtureEnv(ROOT).FLUENT_AUDIO_MANIFESTS;
  writeFileSync(join(dir, 'audio-manifest.json'), readFileSync(join(fixtures, 'audio-manifest.json')));
  const listen = JSON.parse(readFileSync(join(fixtures, 'listen-manifest.json'), 'utf8'));
  listen.prompts = listen.prompts.filter(
    (p: { cue: string; locale: string }) => !(p.cue === 'summary.30' && p.locale === 'en')
  );
  writeFileSync(join(dir, 'listen-manifest.json'), JSON.stringify(listen));
  return dir;
}

/** Plays the learner's list for a moment with a network, as someone does before leaving: Listen's files are kept */
async function listenOnce(page: Page): Promise<void> {
  await saveMisses(page, (await recordedCards(page)).slice(0, 5));
  await page.reload();
  await page.waitForSelector('article.card');
  await openTab(page, 'Listen');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await expect(page.getByRole('button', { name: 'Next expression' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.goto('/');
  await page.waitForSelector('article.card');
}

/** The paths this phone keeps in the service worker's file cache */
const keptFiles = (page: Page) =>
  page.evaluate(async () => {
    const cache = await caches.open('fluent-assets-v1');
    return (await cache.keys()).map((r) => new URL(r.url).pathname);
  });

/** The files the active release's Listen index for one language names, and that index's own address */
const listenFiles = (page: Page, locale: string) =>
  page.evaluate(async (locale) => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(meta)).json();
    const index: string = manifest.content.listen.locales[locale];
    const shard = await (await fetch(index)).json();
    const urls = [...Object.values(shard.prompts), ...Object.values(shard.meanings)].map(
      (ref) => (ref as string[])[0]!
    );
    return { index, recordings: [...new Set(urls)] };
  }, locale);

test(
  'Listen still plays with no network after an update that changed its recordings (R290)',
  { tag: ['@regression', '@C-UPDATES-09'] },
  async ({ learner: { page }, context }) => {
    buildContent();
    await adopt(page, await publish(`listen-a-${Date.now().toString(36)}`));
    await listenOnce(page);
    const manifests = listenChanged();
    try {
      buildContent(manifests);
      const genB = await publish(`listen-${Date.now().toString(36)}`);
      await adopt(page, genB);
    } finally {
      buildContent();
      rmSync(manifests, { recursive: true, force: true });
    }

    // Opened again from the Home Screen in the car, with no network
    await context.setOffline(true);
    await page.goto('/');
    await page.waitForSelector('article.card .hero', { timeout: 15_000 });
    await openTab(page, 'Listen');
    await expect(page.getByText('You stopped here.')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await context.setOffline(false);
  }
);

test(
  'the cleanup after an update keeps the Listen recordings the new release still uses (R295)',
  { tag: ['@regression', '@C-UPDATES-09'] },
  async ({ learner: { page } }) => {
    buildContent();
    await adopt(page, await publish(`listen-a-${Date.now().toString(36)}`));
    await listenOnce(page);
    const history = await historyCount(page);
    const before = await listenFiles(page, 'en');
    expect(await keptFiles(page)).toEqual(expect.arrayContaining([before.index, ...before.recordings]));

    // Release B changes the English Listen index; the learner does not open Listen before release C arrives
    const manifests = listenChanged();
    try {
      buildContent(manifests);
      const genB = await publish(`listen-b-${Date.now().toString(36)}`);
      await adopt(page, genB);
      // The pages that used the first release were a day ago
      await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const r = indexedDB.open('fluent-release');
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const store = db.transaction('pins', 'readwrite').objectStore('pins');
        await new Promise<void>((resolve) => {
          store.openCursor().onsuccess = (e) => {
            const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
            if (!cursor) return resolve();
            cursor.update({ ...cursor.value, at: cursor.value.at - 25 * 3_600_000 });
            cursor.continue();
          };
        });
        db.close();
      });
      const genC = await publish(`listen-c-${genB}`);
      await adopt(page, genC);
    } finally {
      buildContent();
      rmSync(manifests, { recursive: true, force: true });
    }

    // Ten seconds after release C starts, the cleanup removes what no kept release uses: the first Listen index
    await expect.poll(async () => (await keptFiles(page)).includes(before.index), { timeout: 30_000 }).toBe(false);
    expect(await historyCount(page), 'the cleanup never touches the learner’s history').toBe(history);
    const now = await listenFiles(page, 'en');
    expect(now.recordings.length, 'release C still uses the narration recordings').toBeGreaterThan(0);
    expect(await keptFiles(page), 'the narration recordings release C uses are still on the phone').toEqual(
      expect.arrayContaining(now.recordings)
    );
  }
);

/** The pages the service worker keeps for its releases, by path */
const keptPages = (page: Page) =>
  page.evaluate(async () => (await (await caches.open('fluent-html-v1')).keys()).map((r) => new URL(r.url).pathname));
/** Removes the installed release's page and nothing else, as WebKit did once in a recording (cause not proven) */
const losePage = (page: Page) =>
  page.evaluate(async () => {
    const cache = await caches.open('fluent-html-v1');
    for (const r of await cache.keys()) await cache.delete(r);
  });

test(
  'an installed app that lost its page does not claim to work offline, and one launch online keeps the page again (R508)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    const kept = await keptPages(page);
    expect(kept).toHaveLength(1);
    await losePage(page);
    expect((await workerStatus(page)).offlineReady, 'no page, no promise of working offline').toBe(false);

    // Online the app opens from the network, and the worker keeps those exact bytes again
    await page.reload();
    await page.waitForSelector('article.card');
    await expect.poll(() => keptPages(page)).toEqual(kept);
    expect((await workerStatus(page)).offlineReady).toBe(true);

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.locator('article.card')).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  }
);

// The write that keeps the page again can fail: the app still opens online (beside R508)
test('a phone too full to keep the page again still opens online, and keeps it once there is room', async ({
  learner: { page },
  context,
  browserName
}) => {
  test.skip(browserName !== 'chromium', 'only Chrome lets a test set how much a site may store (checked 2026-12-22)');
  await offlineReady(page);
  const kept = await keptPages(page);
  await losePage(page);
  const origin = new URL(BASE).origin;
  const cdp = await context.newCDPSession(page);
  const used = await page.evaluate(async () => (await navigator.storage.estimate()).usage ?? 0);
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: used });
  try {
    await page.reload();
    await page.waitForSelector('article.card');
    await wait(1500); // time for a write that cannot happen
    expect(await keptPages(page)).toEqual([]);
    expect((await workerStatus(page)).offlineReady).toBe(false);
  } finally {
    await cdp.send('Storage.overrideQuotaForOrigin', { origin });
  }
  await page.reload();
  await page.waitForSelector('article.card');
  await expect.poll(() => keptPages(page)).toEqual(kept);
});
