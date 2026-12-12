#!/usr/bin/env node
/**
 * Release update behaviour against a local Worker (spec tests A03, A06, A10):
 *  - an installed app discovers a new publication in the background and stages it,
 *  - only changed objects are downloaded (content shards are reused),
 *  - the running page stays on its release; the next launch adopts the new one,
 *  - a republished older generation (rollback) is adopted the same way.
 *
 * Needs a running local Worker (npm run dev) and FLUENT_PUBLISH_TOKEN from worker/.dev.vars. The script
 * builds and publishes its own variants by changing apps/learner/src/lib/build-mark.ts, then restores it.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { BASE, LOG, PHONE, chromium, freshEmail, invite, report, signIn, wait } from './helpers.mjs';

const EMAIL = freshEmail('updates');
const MARK_FILE = 'apps/learner/src/lib/build-mark.ts';
const { check, watch, finish } = report();
invite(EMAIL);

function publish(mark) {
  writeFileSync(MARK_FILE, `/** Changes only to prove partial updates in tests/e2e/updates.mjs. */\nexport const BUILD_MARK = '${mark}';\n`);
  execFileSync('npm', ['run', 'build:learner'], { stdio: 'ignore' });
  execFileSync('node', ['tools/release/assemble-release.mjs'], { stdio: 'ignore' });
  const out = execFileSync('node', ['tools/release/publish.mjs', '--url', BASE], { env: { ...process.env }, encoding: 'utf8' });
  return Number(/generation (\d+)/.exec(out)?.[1]);
}

const logLines = () => readFileSync(LOG, 'utf8').split('\n');
const requestsSince = (n, prefix) => logLines().slice(n).filter((l) => l.includes(` ${prefix}`) && /GET \/(assets|content|releases|audio)\//.test(l));

const genA = publish('A');
const browser = await chromium.launch();
const context = await browser.newContext(PHONE);
const page = await context.newPage();
watch(page);
await signIn(page, EMAIL);
await page.waitForFunction(() => navigator.serviceWorker?.controller);

const status = () =>
  page.evaluate(
    (type) =>
      new Promise((resolve) => {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => resolve(e.data.status);
        navigator.serviceWorker.controller.postMessage({ type, protocol: 1 }, [ch.port2]);
      }),
    'status'
  );
const checkUpdate = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => resolve(e.data.status);
        navigator.serviceWorker.controller.postMessage({ type: 'check-update', protocol: 1 }, [ch.port2]);
      })
  );

await wait(2500);
let s = await status();
check('installed release is active and offline ready', s.activeGeneration === genA && s.offlineReady, JSON.stringify(s));

// Publish B: one code change, identical content.
const before = logLines().length;
const genB = publish('B');
s = await checkUpdate();
await wait(1500);
s = await status();
check('new publication staged in the background', s.updateReady === true, JSON.stringify(s));
const fetched = requestsSince(before, 'GET');
const content = fetched.filter((l) => l.includes('/content/'));
const assets = fetched.filter((l) => l.includes('/assets/'));
check('content shards were not downloaded again', content.length === 0, `${content.length} content requests`);
check('only the changed code was downloaded', assets.length >= 1 && assets.length <= 3, `${assets.length} asset requests`);
const running = await page.evaluate(() => document.querySelector('meta[name="fluent-publication"]').content);
check('running page stays on its release', Number(running) === genA, running);

await page.reload();
await page.waitForSelector('article.card');
const after = await page.evaluate(() => document.querySelector('meta[name="fluent-publication"]').content);
check('next launch adopts the staged release', Number(after) === genB, after);

// Offline relaunch after the update still works.
await wait(1500);
await context.setOffline(true);
await page.reload();
await page.waitForSelector('article.card', { timeout: 10000 });
check('updated release opens offline', true);
await context.setOffline(false);

// Rollback: republish A's content as a newer generation.
const genC = publish('A');
check('rollback publishes a higher generation', genC > genB, `${genB} -> ${genC}`);
await checkUpdate();
await wait(1500);
await page.reload();
await page.waitForSelector('article.card');
const rolled = await page.evaluate(() => document.querySelector('meta[name="fluent-publication"]').content);
check('clients adopt the rollback generation', Number(rolled) === genC, rolled);

writeFileSync(MARK_FILE, `/** Changes only to prove partial updates in tests/e2e/updates.mjs. */\nexport const BUILD_MARK = 'release';\n`);
await browser.close();
finish();
