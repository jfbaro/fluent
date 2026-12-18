/** A separate entry per tap survives a trip to GitHub, including a page closed by iOS (0150). */
import type { IssueDetails } from '@fluent/shared/api';
import { DAY_MS, utcDay } from '@fluent/shared/time';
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
  localStorage.setItem(PREFIX + id, JSON.stringify(attempt));
  return id;
}

export async function attachFaults(id: string, accountId: string): Promise<void> {
  const days = await records(accountId);
  const item = localStorage.getItem(PREFIX + id);
  if (!item) return;
  const attempt = JSON.parse(item) as Attempt;
  if (!attempt.details || attempt.accountId !== accountId) return;
  const since = utcDay(Date.now() - DAY_MS);
  attempt.details.faults = days
    .filter((d) => !d.localOnly && d.day >= since)
    .flatMap((d) => d.data.faults ?? [])
    .reverse()
    .slice(0, 5);
  localStorage.setItem(PREFIX + id, JSON.stringify(attempt));
}

const sending = new Set<string>();

export async function sendAttempts(accountId: string, sharing: boolean, diagnostics: boolean): Promise<void> {
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
  // Finish removing details before the first request can fail or the phone can suspend.
  if (!sharing) {
    for (const key of keys) {
      const item = localStorage.getItem(key);
      if (!item) continue;
      const attempt = JSON.parse(item) as Attempt;
      if (attempt.accountId === accountId) localStorage.setItem(key, JSON.stringify({ id: attempt.id }));
    }
  }
  if (!navigator.onLine) return;
  for (const key of keys) {
    const item = localStorage.getItem(key);
    if (!item) continue;
    const attempt = JSON.parse(item) as Attempt;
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
      if (response.ok || response.status === 400) localStorage.removeItem(key);
      if (!response.ok) return;
    } finally {
      sending.delete(key);
    }
  }
}
