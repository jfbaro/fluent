/// <reference lib="webworker" />
/**
 * Faults (decision 0116): kept in the usage store for the app to count at its next start, as the worker knows no
 * account. Each is kept once per kind, name and place in this worker's life, and never awaited where a page waits.
 */
import type { FaultKind } from '@fluent/shared/usage';
import { codePlace, eventPlace, faultName } from '../lib/usage/faults.ts';
import { addUnclaimed } from '../lib/usage/usage-store.ts';
import { control, getRelease } from './records.ts';

declare const self: ServiceWorkerGlobalScope;

const noted = new Set<string>();

/** Keeps a fault with the release it concerns: the one running, the one being downloaded, or a given generation */
export function noteFault(
  kind: FaultKind,
  err: unknown,
  where: string,
  release: 'active' | 'candidate' | number = 'active'
): void {
  try {
    const name = faultName(err);
    const key = `${kind}|${name}|${where}`;
    if (noted.has(key) || noted.size >= 50) return;
    noted.add(key);
    void (async () => {
      let generation = typeof release === 'number' ? release : 0;
      if (typeof release !== 'number') {
        const ctl = await control();
        generation =
          (await getRelease(release === 'candidate' ? (ctl.candidate ?? ctl.active) : ctl.active))?.generation ?? 0;
      }
      await addUnclaimed({ kind, name, where, generation });
    })().catch(() => undefined);
  } catch {
    /* keeping a fault must never become one */
  }
}

self.addEventListener('error', (e) => noteFault('worker', e.error, eventPlace(e, self.location.origin)));
self.addEventListener('unhandledrejection', (e) =>
  noteFault('worker', e.reason, codePlace((e.reason as { stack?: unknown } | null)?.stack, self.location.origin))
);
