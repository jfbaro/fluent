/**
 * Second half of the update rehearsal (decision 0108). The phone that install-base.spec.ts set up on a release that
 * phones still run now meets this commit, as a phone meets a production deploy: the same database and objects, a new
 * Worker, a new /sw.js and a new release. It must:
 *
 *  1. open the release it has with no network, right after the new one is out;
 *  2. keep working when the network goes away halfway through downloading the new release;
 *  3. start the new release under its old service worker, if the old worker takes it, before the new worker arrives;
 *  4. take the new worker and the new release within a few launches, still signed in, with its history, and open
 *     offline;
 *  5. with its session ended (its cookie ran out), go back when the previous release is republished (the admin's
 *     Republish, the way back from a bad release);
 *  6. still with no session, come forward again when this release is republished: the base's page, which may have no
 *     way to ask for a sign-in, takes this release (R112);
 *  7. keep working when the Worker itself is rolled back (`wrangler rollback` puts the previous /sw.js back), and
 *     take the new worker again after.
 *
 * Step 7 runs from the newest base only (REHEARSAL_ROLLBACK), the release a Worker rollback would go back to.
 *
 * Every launch on the way must start the app. Run it with tools/release/rehearse-upgrade.mjs, never alone.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { adminSession, BASE, fakeHumanCheck, quietPrompts, ROOT, wait } from '../support/fluent.ts';
import {
  historyCount,
  onScreen,
  openPhone,
  phonePage,
  workerRecords,
  type BaseResult,
  type OnScreen,
  type PhoneProject
} from './phone.ts';

/** Launches a phone gets to take a new release: one finds and downloads it, the next opens it, and one to spare */
const LAUNCHES = 3;
/** How long one launch waits for the service worker to download a release it found */
const DOWNLOAD_MS = 45_000;
const SERVED_WORKER = join(ROOT, 'build/worker-assets/sw.js');

/** The study card or All done: what every release since generation 3 shows once it has started */
async function appStarted(page: Page): Promise<void> {
  await page.locator('article.card, h2.state-title').first().waitFor({ timeout: 20_000 });
  expect(new URL(page.url()).pathname, 'the learner is still signed in').not.toMatch(/^\/(sign-in|welcome)/);
}

/** Opens the app as a launch from the Home Screen does: a fresh navigation the service worker answers */
async function launch(page: Page): Promise<OnScreen> {
  // A launch that does not open is the failure this rehearsal looks for: say so, never wait for the test's timeout
  await page.goto(`${BASE}/`, { timeout: 30_000 });
  await appStarted(page);
  return onScreen(page);
}

/** Waits until the service worker has the release with `manifest` downloaded and verified, or serves it already */
async function downloaded(page: Page, manifest: string, timeoutMs = DOWNLOAD_MS): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const { active, candidate } = await workerRecords(page);
    if (active?.manifest === manifest || (candidate?.manifest === manifest && candidate.state === 'ready')) return true;
    await wait(500);
  }
  return false;
}

/** Launches until the release with `manifest` is on screen; returns how many launches it took, or 0 */
async function launchUntil(page: Page, manifest: string, launches = LAUNCHES): Promise<number> {
  for (let n = 1; n <= launches; n++) {
    if ((await launch(page)).manifest === manifest) return n;
    await downloaded(page, manifest);
  }
  return 0;
}

/** Waits until the release on screen has told its service worker that it started (it is no longer on trial) */
async function acknowledged(page: Page): Promise<void> {
  await expect.poll(async () => (await workerRecords(page)).active?.state, { timeout: 15_000 }).toBe('healthy');
}

/** The release manifest named by the page the Worker serves now */
async function servedManifest(): Promise<string> {
  const html = await (await fetch(`${BASE}/`)).text();
  return /<meta\s+name="fluent-release-manifest"\s+content="([^"]*)"/.exec(html)?.[1] ?? '';
}

/**
 * Counts, across launches, every time a new service worker took over the open page. The browser installs a new worker
 * by itself (the page asks it 5 seconds after a launch, and the browser looks at navigations); no test code asks.
 */
async function countWorkerChanges(phone: BrowserContext): Promise<void> {
  await phone.addInitScript(() =>
    navigator.serviceWorker?.addEventListener('controllerchange', () =>
      localStorage.setItem(
        'rehearsal.workerChanges',
        String(Number(localStorage.getItem('rehearsal.workerChanges')) + 1)
      )
    )
  );
}

const workerChanges = (page: Page) => page.evaluate(() => Number(localStorage.getItem('rehearsal.workerChanges')));

/** Launches until the browser has put a new service worker in charge; returns how many launches it took, or 0 */
async function launchUntilWorkerChanges(page: Page): Promise<number> {
  const before = await workerChanges(page);
  for (let n = 1; n <= LAUNCHES; n++) {
    await launch(page);
    const changed = await expect
      .poll(() => workerChanges(page), { timeout: 15_000 })
      .toBeGreaterThan(before)
      .then(
        () => true,
        () => false
      );
    if (changed) return n;
  }
  return 0;
}

/** Whether the service worker the browser runs is the one the Worker serves now (nothing newer left to install) */
async function workerIsCurrent(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return false;
    await reg.update();
    return !reg.installing && !reg.waiting;
  });
}

test('update rehearsal: a phone on a live release takes this commit, and goes back and forth', async ({
  browser
}, testInfo) => {
  test.setTimeout(600_000);
  const profile = process.env.REHEARSAL_PROFILE;
  const baseDir = process.env.REHEARSAL_BASE;
  const resultFile = process.env.REHEARSAL_RESULT;
  if (!profile || !baseDir || !resultFile) throw new Error('run this through tools/release/rehearse-upgrade.mjs');
  const base = JSON.parse(readFileSync(resultFile, 'utf8')) as BaseResult;
  const project = testInfo.project.name as PhoneProject;
  const baseWorker = readFileSync(join(baseDir, 'build/worker-assets/sw.js'));
  const candidateWorker = readFileSync(SERVED_WORKER);
  const notes: string[] = [];
  const note = (text: string) => {
    notes.push(text);
    testInfo.annotations.push({ type: 'rehearsal', description: text });
  };

  // The Worker answers before tools/release/dev.mjs has published this commit's release, and until then it still serves
  // the base's. Wait for the new one before anything else: the next lines replace /sw.js, which makes Wrangler reload
  // the Worker, and a reload under the publish can cut one of its answers and leave no release to find.
  await expect
    .poll(servedManifest, { message: 'this commit published a release of its own', timeout: 180_000 })
    .not.toBe(base.onScreen.manifest);
  const candidate = await servedManifest();

  // Until step 4 the Worker serves the base's /sw.js: the phone keeps its old service worker, as a phone does that
  // has not looked for a new worker yet, and steps 1 to 3 show the old worker handles this release.
  const workerChanged = !baseWorker.equals(candidateWorker);
  if (workerChanged) writeFileSync(SERVED_WORKER, baseWorker);
  /** Starts the phone's browser on its profile, as a phone does after the app was closed or the phone restarted */
  const start = async () => {
    const phone = await openPhone(project, profile);
    await fakeHumanCheck(phone);
    await quietPrompts(phone);
    await countWorkerChanges(phone);
    return { phone, page: await phonePage(phone) };
  };
  let { phone, page } = await start();
  const admin = await adminSession(browser);
  try {
    const listed = (await admin.call('GET', '/api/v1/admin/publications')).json() as {
      publications: { generation: number }[];
    };
    const candidateGeneration = listed.publications[0]!.generation;
    note(`base ${base.onScreen.generation} (${base.history} ratings), this commit generation ${candidateGeneration}`);

    await test.step('1. opens the release it has, with no network, right after the new one is out', async () => {
      await phone.setOffline(true);
      expect((await launch(page)).manifest).toBe(base.onScreen.manifest);
      await phone.setOffline(false);
    });

    await test.step('2. keeps working when the network goes away halfway through the download', async () => {
      // Chrome lets a test hold one of the new release's files; Safari's service worker requests pass Playwright by,
      // so there the network goes away as soon as the download has started.
      const held: Route[] = [];
      if (project === 'chrome') await phone.route('**/assets/**', (route) => void held.push(route));
      expect((await launch(page)).manifest).toBe(base.onScreen.manifest);
      await expect
        .poll(async () => (await workerRecords(page)).candidate?.manifest, { timeout: DOWNLOAD_MS })
        .toBe(candidate);
      await phone.setOffline(true);
      for (const route of held) await route.abort('internetdisconnected').catch(() => undefined);
      await phone.unrouteAll({ behavior: 'ignoreErrors' });
      // In Chrome the download is surely incomplete, so the release it has opens. In Safari it may have finished, and
      // then the new release opens, which is as good (it was verified).
      const opened = (await launch(page)).manifest;
      if (project === 'chrome') expect(opened, 'the release it has still opens offline').toBe(base.onScreen.manifest);
      else expect([base.onScreen.manifest, candidate]).toContain(opened);
      // The phone restarts, so no request the test held or let go is left behind in the browser for the steps after
      await phone.close();
      ({ phone, page } = await start());
    });

    await test.step('3. under its old service worker, every launch starts the app', async () => {
      if (!workerChanged) return note('the service worker did not change');
      const n = await launchUntil(page, candidate);
      if (n === 0) return note('the old service worker waits for the new one before it takes this release');
      await acknowledged(page);
      note(`the old service worker took this release on launch ${n}, and it started`);
    });

    await test.step('4. takes the new worker and release, signed in, with its history, and opens offline', async () => {
      writeFileSync(SERVED_WORKER, candidateWorker);
      if (workerChanged) {
        const n = await launchUntilWorkerChanges(page);
        expect(n, 'the browser installed the new service worker by itself').toBeGreaterThan(0);
        note(`the new service worker took over at launch ${n}`);
      }
      const n = await launchUntil(page, candidate);
      expect(n, `this release on screen within ${LAUNCHES} launches`).toBeGreaterThan(0);
      await acknowledged(page);
      await expect.poll(() => workerIsCurrent(page), { timeout: 30_000 }).toBe(true);
      expect(await historyCount(page), 'the learner keeps every rating').toBeGreaterThanOrEqual(base.history);
      const me = await page.request.get(`${BASE}/api/v1/me`);
      expect(me.status(), 'the session survives the update').toBe(200);
      note(`this release on screen at launch ${n}`);
      await phone.setOffline(true);
      expect((await launch(page)).manifest).toBe(candidate);
      await phone.setOffline(false);
    });

    await test.step('5. with its session ended, goes back when the previous release is republished', async () => {
      await phone.clearCookies();
      const res = await admin.call('POST', `/api/v1/admin/publications/${base.onScreen.generation}/republish`);
      expect(res.status, res.body).toBe(201);
      const n = await launchUntil(page, base.onScreen.manifest);
      expect(n, `the previous release back on screen within ${LAUNCHES} launches`).toBeGreaterThan(0);
      await acknowledged(page);
      note(`with no session, the republished previous release on screen at launch ${n}`);
      expect(await historyCount(page)).toBeGreaterThanOrEqual(base.history);
      await phone.setOffline(true);
      expect((await launch(page)).manifest).toBe(base.onScreen.manifest);
      await phone.setOffline(false);
    });

    await test.step('6. with no session, comes forward again when this release is republished (decision 0113)', async () => {
      const res = await admin.call('POST', `/api/v1/admin/publications/${candidateGeneration}/republish`);
      expect(res.status, res.body).toBe(201);
      const n = await launchUntil(page, candidate);
      expect(n, `this release back on screen within ${LAUNCHES} launches`).toBeGreaterThan(0);
      await acknowledged(page);
      note(`with no session, this release republished on screen at launch ${n}`);
      expect(await historyCount(page)).toBeGreaterThanOrEqual(base.history);
    });

    if (!process.env.REHEARSAL_ROLLBACK) return note('no Worker rollback: production would roll back to a newer one');

    await test.step('7. keeps working when the Worker is rolled back to the previous /sw.js, and after', async () => {
      if (!workerChanged) return note('the service worker did not change, so a Worker rollback keeps it');
      writeFileSync(SERVED_WORKER, baseWorker);
      expect(await launchUntilWorkerChanges(page), 'the previous service worker came back').toBeGreaterThan(0);
      expect((await launch(page)).manifest, 'it serves this release').toBe(candidate);
      expect(await historyCount(page)).toBeGreaterThanOrEqual(base.history);
      await phone.setOffline(true);
      expect((await launch(page)).manifest).toBe(candidate);
      await phone.setOffline(false);
      writeFileSync(SERVED_WORKER, candidateWorker);
      expect(await launchUntilWorkerChanges(page), 'this service worker came back').toBeGreaterThan(0);
      expect((await launch(page)).manifest).toBe(candidate);
      note('under the previous worker after a Worker rollback this release kept opening, offline too, and back after');
    });
  } finally {
    writeFileSync(SERVED_WORKER, candidateWorker);
    console.log(`Update rehearsal (${project}):\n${notes.map((n) => `  - ${n}`).join('\n')}`);
    await admin.context.close();
    await phone.close();
  }
});
