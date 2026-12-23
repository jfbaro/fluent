/** A separate entry per tap survives an offline launch or a page closed by iOS (0150). */
import type { IssueDetails } from '@fluent/shared/api';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { connection } from '../platform/connection.ts';
import { localKeys, readLocal, removeLocal, writeLocal } from '../storage/local-record.ts';
import { records } from './usage-store.ts';

const PREFIX = 'fluent.issue.';
interface Attempt {
  id: string;
  accountId?: string;
  at?: number;
  details?: IssueDetails;
}

export function queueAttempt(accountId: string | null, details: IssueDetails): string {
  const id = crypto.randomUUID();
  const attempt: Attempt = accountId ? { id, accountId, at: Date.now(), details } : { id };
  writeLocal(PREFIX + id, attempt);
  return id;
}

export async function attachFaults(id: string, accountId: string): Promise<void> {
  const days = await records(accountId);
  const attempt = readLocal<Attempt>(PREFIX + id);
  if (!attempt?.details || attempt.accountId !== accountId) return;
  const since = utcDay(Date.now() - DAY_MS);
  attempt.details.faults = days
    .filter((d) => !d.localOnly && d.day >= since)
    .flatMap((d) => d.data.faults ?? [])
    .reverse()
    .slice(0, 5);
  writeLocal(PREFIX + id, attempt);
}

const sending = new Set<string>();

export async function sendAttempts(accountId: string, sharing: boolean, diagnostics: boolean): Promise<void> {
  const keys = localKeys(PREFIX);
  // Finish removing details before the first request can fail or the phone can suspend.
  if (!sharing) {
    for (const key of keys) {
      const attempt = readLocal<Attempt>(key);
      if (attempt?.accountId === accountId) writeLocal(key, { id: attempt.id });
    }
  }
  if (!connection.online) return;
  for (const key of keys) {
    const attempt = readLocal<Attempt>(key);
    if (!attempt?.id) {
      removeLocal(key); // A damaged entry would otherwise stop every later one
      continue;
    }
    if (attempt.accountId && attempt.accountId !== accountId) continue;
    if ((!sharing && attempt.details) || sending.has(key)) continue;
    if (!diagnostics && attempt.details) delete attempt.details.faults;
    sending.add(key);
    try {
      const response = await fetch('/api/v1/issue-attempts', {
        method: 'POST',
        credentials: attempt.details ? 'same-origin' : 'omit',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(attempt),
        keepalive: true
      });
      if (response.ok || response.status === 400) removeLocal(key);
      if (!response.ok) return;
    } finally {
      sending.delete(key);
    }
  }
}
