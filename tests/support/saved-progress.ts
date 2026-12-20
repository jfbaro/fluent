import type { Page } from '@playwright/test';
import type { ProgressSyncResponse, PulledBatch } from '@fluent/shared/progress-sync';
import { BASE } from './fluent.ts';

/** Read as this learner's other phone. Works even while this page simulates being offline. */
export async function savedProgress(page: Page): Promise<PulledBatch[]> {
  const me = await page.request.get(BASE + '/api/v1/me');
  if (!me.ok()) throw Error('Test account session unavailable');
  const { user } = await me.json();
  const batches: PulledBatch[] = [];
  let cursor = 0,
    cursorId: string | null = null,
    erased: string | null = null,
    part: ProgressSyncResponse['page'];
  for (;;) {
    const result = await page.request.post(BASE + '/api/v1/progress/sync', {
      headers: { Origin: BASE },
      data: { accountId: user.id, cursor, cursorId, erased, format: 2, page: part, push: [] }
    });
    if (!result.ok()) throw Error('Cannot read test progress: ' + result.status());
    const reply: ProgressSyncResponse = await result.json();
    // An account whose progress was reset (decision 0402): read again as a phone that has applied the reset
    if (reply.erased) {
      erased = reply.erased;
      continue;
    }
    batches.push(...reply.pull);
    if (!reply.more) return batches;
    cursor = reply.cursor;
    cursorId = reply.cursorId;
    part = reply.page;
  }
}
