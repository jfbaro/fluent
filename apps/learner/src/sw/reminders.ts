/// <reference lib="webworker" />
/**
 * Study reminders by Web Push (docs/decisions/0024). The push carries no text; the words are the ones the page last
 * gave in the learner's interface language. Every push must show a notification.
 */
import { kvGet } from './records.ts';

declare const self: ServiceWorkerGlobalScope;

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const copy = await kvGet<{ title: string; body: string }>('reminderCopy').catch(() => undefined);
      await self.registration.showNotification(copy?.title ?? 'Fluent', {
        body: copy?.body ?? '',
        tag: 'fluent-reminder',
        data: { url: '/' }
      });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (open) await open.focus();
      else await self.clients.openWindow('/');
    })()
  );
});
