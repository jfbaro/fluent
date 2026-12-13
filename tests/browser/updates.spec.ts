/**
 * Releases (cache specification, decision 0004): background discovery, partial downloads, adoption at the
 * next launch, rollback by the owner, and automatic rollback of a release that fails to start twice.
 * Builds and publishes its own variants by changing apps/learner/src/lib/build-mark.ts, then restores it.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { fixtureEnv } from '../../tools/audio/audio-folders.mjs';
import { BASE, ROOT, offlineReady, readLog, wait, workerStatus } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const MARK_FILE = join(ROOT, 'apps/learner/src/lib/build-mark.ts');
const MARK_HEADER = '/** Changes only to prove partial updates in tests/browser/updates.spec.ts. */\n';
const publishToken = () =>
  process.env.FLUENT_PUBLISH_TOKEN ??
  /PUBLISH_TOKEN=(\S+)/.exec(readFileSync(join(ROOT, 'worker/.dev.vars'), 'utf8'))?.[1];

/**
 * The local Worker reloads a moment after a build changes its files, and a request in flight during the
 * reload is cut off. Waits for a reload that starts within a few seconds of the build to finish.
 */
async function settled(logFrom: number): Promise<void> {
  const startBy = Date.now() + 4000;
  const deadline = Date.now() + 30_000;
  for (;;) {
    const log = readLog().slice(logFrom);
    const reloading = log.lastIndexOf('Reloading local server');
    if (reloading === -1 && Date.now() > startBy) return;
    if (reloading !== -1 && log.lastIndexOf('Local server updated and ready') > reloading) return;
    if (Date.now() > deadline) throw new Error('the local Worker did not finish reloading');
    await wait(100);
  }
}

async function publish(mark: string): Promise<number> {
  const logFrom = readLog().length;
  writeFileSync(MARK_FILE, `${MARK_HEADER}export const BUILD_MARK = '${mark}';\n`);
  execFileSync('npm', ['run', 'build:learner'], { cwd: ROOT, stdio: 'ignore' });
  execFileSync('node', ['tools/release/assemble-release.mjs'], { cwd: ROOT, stdio: 'ignore' });
  await settled(logFrom);
  // The test recordings the local Worker was started with (--audio-fixtures), not the recorded ones in content/audio
  const out = execFileSync('node', ['tools/release/publish.mjs', '--url', BASE, '--note', `test ${mark}`], {
    cwd: ROOT,
    env: { ...process.env, ...fixtureEnv(ROOT), FLUENT_PUBLISH_TOKEN: publishToken() },
    encoding: 'utf8'
  });
  return Number(/generation (\d+)/.exec(out)?.[1]);
}

const logLines = () => readLog().split('\n');
const publication = (page: Page) =>
  page.evaluate(() => Number(document.querySelector<HTMLMetaElement>('meta[name="fluent-publication"]')!.content));
const checkForUpdate = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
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
        const s = (await workerStatus(page)) as unknown as { updateReady?: boolean; activeGeneration: number };
        return s.updateReady === true || s.activeGeneration === generation;
      },
      { timeout: 20_000 }
    )
    .toBe(true);
  await page.reload();
  await page.waitForSelector('article.card');
  expect(await publication(page)).toBe(generation);
  await wait(1500); // the release confirms it started
}

const scripts = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLScriptElement>('script[src]')].map((s) => new URL(s.src).pathname)
  );

test.describe.configure({ mode: 'serial', timeout: 300_000 });

test.afterAll(() => {
  writeFileSync(MARK_FILE, `${MARK_HEADER}export const BUILD_MARK = 'release';\n`);
});

test('a new release downloads only what changed, waits for the next launch, and works offline', async ({
  learner: { page },
  context
}) => {
  const genA = await publish('A');
  await adopt(page, genA);

  const before = logLines().length;
  const genB = await publish('B');
  await checkForUpdate(page);
  await expect
    .poll(async () => (await workerStatus(page)) as unknown as { updateReady: boolean }, { timeout: 20_000 })
    .toMatchObject({ updateReady: true });
  const fetched = logLines()
    .slice(before)
    .filter((l) => /GET \/(assets|content|releases|audio)\//.test(l));
  expect(
    fetched.filter((l) => l.includes('/content/')),
    'content shards are reused'
  ).toHaveLength(0);
  const assets = fetched.filter((l) => l.includes('/assets/'));
  // A change to the app's own code: its main script, plus the Listen scripts (loaded on demand) that import from it.
  // Shared libraries, styles, fonts and icons are reused.
  expect(assets.length).toBeGreaterThanOrEqual(1);
  expect(assets.length).toBeLessThanOrEqual(5);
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
});

test('a release that fails to start twice rolls back by itself', async ({
  learner: { page },
  context,
  consoleErrors
}) => {
  const genA = await publish('A2');
  await adopt(page, genA);
  const scriptsOfA = new Set(await scripts(page));

  const genB = await publish('B2');
  await checkForUpdate(page);
  await expect
    .poll(async () => (await workerStatus(page)) as unknown as { updateReady: boolean }, { timeout: 20_000 })
    .toMatchObject({ updateReady: true });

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
  // B's missing code fails to load on purpose. Chrome reports it as a network error (expected by the fixture);
  // Safari words it differently and names the script.
  const damaged = (e: string) =>
    e.includes('FetchEvent.respondWith received an error: TypeError: Load failed') ||
    onlyB.some((path) => e === `Cannot load ${new URL(path, page.url()).href}.`);
  consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !damaged(e)));
});
