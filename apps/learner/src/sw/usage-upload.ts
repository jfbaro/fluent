/// <reference lib="webworker" />
/**
 * Usage statistics upload after the app closed (docs/decisions/0011). Chrome on Android only; elsewhere the page
 * uploads at the next launch. The page registers both tags.
 */
import { USAGE_SYNC_TAG } from '@fluent/shared/usage';
import { uploadIfDue } from '../lib/usage/usage-store.ts';

declare const self: ServiceWorkerGlobalScope;

interface SyncEventLike extends ExtendableEvent {
  readonly tag: string;
}

self.addEventListener(
  'sync' as keyof ServiceWorkerGlobalScopeEventMap,
  ((event: SyncEventLike) => {
    if (event.tag !== USAGE_SYNC_TAG) return;
    // A rejected promise asks the browser to retry the sync later with its own backoff.
    event.waitUntil(
      uploadIfDue().then((outcome) => {
        if (outcome === 'offline' || outcome === 'failed') throw new Error(`usage upload ${outcome}`);
      })
    );
  }) as EventListener
);

self.addEventListener(
  'periodicsync' as keyof ServiceWorkerGlobalScopeEventMap,
  ((event: SyncEventLike) => {
    if (event.tag === USAGE_SYNC_TAG) event.waitUntil(uploadIfDue().then(() => undefined));
  }) as EventListener
);
