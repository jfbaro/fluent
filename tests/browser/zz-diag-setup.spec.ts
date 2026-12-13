/** Temporary diagnostics for the R48 test in CI. Removed before merging. */
import { readLog, signIn, uniqueEmail } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

for (const n of [1, 2, 3, 4, 5, 6]) {
  test(`diag ${n}: download library tapped during setup`, async ({ page, context }) => {
    const t0 = Date.now();
    const logFrom = readLog().length;
    const serverLines = () =>
      readLog()
        .slice(logFrom)
        .split('\n')
        .filter((l) => /(GET|HEAD) \/(\s|releases|content\/(es|fr|pt)|api\/v1\/auth)/.test(l))
        .map((l) => l.replace(/^\[wrangler:info\] /, '').slice(0, 90));
    const log = (...a: unknown[]) => console.log(`[diag ${n} +${Date.now() - t0}ms]`, ...a);
    let finishSetup!: () => void;
    const setupHeld = new Promise<void>((resolve) => (finishSetup = resolve));
    await context.route('**/content/fr.*.json', async (route) => {
      log('held', route.request().url().slice(-30), 'sw', !!route.request().serviceWorker());
      await setupHeld;
      log('continue');
      await route.continue().then(
        () => log('continued'),
        (e: unknown) => log('continue failed', String(e))
      );
    });
    context.on('requestfailed', (r) =>
      log('requestfailed', r.url().slice(-50), r.failure()?.errorText, 'sw', !!r.serviceWorker())
    );
    context.on('requestfinished', (r) => {
      if (/\/(content|releases|audio)\//.test(r.url()))
        void r.response().then((res) => log('finished', r.url().slice(-40), res?.status(), 'sw', !!r.serviceWorker()));
    });
    context.on('serviceworker', (w) => log('serviceworker', w.url()));
    context.on('request', (r) => {
      if (r.serviceWorker()) log('sw req', new URL(r.url()).pathname.slice(0, 44));
    });
    const dbState = () =>
      page.evaluate(
        () =>
          new Promise<string>((resolve) => {
            const open = indexedDB.open('fluent-release');
            open.onerror = () => resolve('no db');
            open.onsuccess = () => {
              const d = open.result;
              const tx = d.transaction(['kv', 'releases', 'verified']);
              const ctl = tx.objectStore('kv').get('control');
              const rels = tx.objectStore('releases').getAll();
              const ver = tx.objectStore('verified').count();
              tx.oncomplete = () => {
                const c = ctl.result as { active: string | null; candidate: string | null } | undefined;
                const r = (rels.result as { snapshotId: string; state: string; generation: number }[]).map(
                  (x) => `${x.snapshotId.slice(0, 6)}:${x.state}:${x.generation}`
                );
                resolve(
                  `active ${c?.active?.slice(0, 6) ?? '-'} cand ${c?.candidate?.slice(0, 6) ?? '-'} rels ${r.join(',')} verified ${ver.result}`
                );
              };
            };
          })
      );
    const status = () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const c = navigator.serviceWorker.controller;
            if (!c) return resolve('no controller');
            const ch = new MessageChannel();
            const t = setTimeout(() => resolve('timeout'), 3000);
            ch.port1.onmessage = (e) => {
              clearTimeout(t);
              const s = e.data?.status;
              resolve(
                s
                  ? `gen ${s.activeGeneration} bulk ${s.bulk} ${s.verifiedBytes}/${s.totalBytes} ready ${s.offlineReady}`
                  : e.data
              );
            };
            c.postMessage({ type: 'status', protocol: 1 }, [ch.port2]);
          })
      );
    await signIn(page, uniqueEmail('diag-setup'));
    log('signed in', 'workers', context.serviceWorkers().length);
    await page.goto('/settings/downloads');
    log('on downloads', await status());
    await page.getByRole('button', { name: 'Download library' }).click();
    const done = page.getByText('Library downloaded');
    await expect(page.getByRole('button', { name: 'Pause download' }).or(done)).toBeVisible();
    log('pause shown', await status(), await dbState());
    finishSetup();
    for (let i = 0; i < 12; i++) {
      if (await done.isVisible()) {
        log('server', JSON.stringify(serverLines()));
        return log('done');
      }
      await page.waitForTimeout(1000);
      log('waiting', await status(), 'workers', context.serviceWorkers().length);
    }
    log('server', JSON.stringify(serverLines()));
    log('db at the end', await dbState());
    throw new Error('Library downloaded never showed');
  });
}
