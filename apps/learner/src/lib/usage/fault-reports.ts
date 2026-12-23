/**
 * Fault reports on the phone (decision 0481). The first of each fault of a UTC day is kept here at once, already
 * cleaned: the places in Fluent's own scripts its stack names, its message without anything that could be the
 * learner's words, and the last actions as counter names. It waits in localStorage, so a page that ends keeps it, and
 * goes to the server within a minute while sharing and fault details are on. Loaded only when a fault happens.
 */
import {
  cleanMessage,
  FAULT_REPORT_DAYS,
  FAULT_REPORTS_PER_UPLOAD,
  ownFrames,
  type FaultReport,
  type FaultReportContext,
  type FaultReportUpload
} from '@fluent/shared/fault-reports';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { FAULT_REPORTS_KEY as KEY, MAX_FAULTS, type UsageFault } from '@fluent/shared/usage';
import { connection } from '../platform/connection.ts';
import { readLocal, removeLocal, writeLocal } from '../storage/local-record.ts';

const ENDPOINT = '/api/v1/fault-reports';

type Kept = FaultReport & { sent?: boolean };
interface Waiting {
  accountId: string;
  /** The UTC day `seen` is for */
  day: string;
  /** The faults of that day that already have a report */
  seen: string[];
  reports: Kept[];
}

/**
 * The reports kept for `accountId`: one not sent for FAULT_REPORT_DAYS, one sent for a day, in case the learner taps
 * Report an issue. Another account's are dropped.
 */
function waiting(accountId: string, now: number): Waiting {
  const kept = readLocal<Waiting>(KEY);
  const own = kept?.accountId === accountId && Array.isArray(kept.reports);
  const day = utcDay(now);
  return {
    accountId,
    day,
    seen: own && kept.day === day && Array.isArray(kept.seen) ? kept.seen : [],
    reports: own ? kept.reports.filter((r) => r.at > now - (r.sent ? DAY_MS : FAULT_REPORT_DAYS * DAY_MS)) : []
  };
}

/** Keeps a report of the first of each fault of the day. Never throws: a report must never become a fault. */
export function keepReport(
  accountId: string,
  fault: Omit<UsageFault, 'count'>,
  err: unknown,
  trail: [number, string][],
  now = Date.now(),
  origin = location.origin
): void {
  try {
    const list = waiting(accountId, now);
    const key = `${fault.kind}|${fault.name}|${fault.where}|${fault.generation}`;
    if (list.seen.includes(key) || list.seen.length >= MAX_FAULTS) return;
    list.seen.push(key);
    const e = (err !== null && typeof err === 'object' ? err : {}) as { message?: unknown; stack?: unknown };
    const report: FaultReport = {
      ...fault,
      at: now,
      message: cleanMessage(e.message),
      frames: ownFrames(e.stack, origin),
      trail
    };
    list.reports = [...list.reports, report].slice(-MAX_FAULTS);
    writeLocal(KEY, list);
  } catch {
    /* recording a fault must never become one */
  }
}

/** Report an issue: the reports of the last day go again, marked, so the server keeps them whatever else it holds */
export function markReported(accountId: string, now = Date.now()): void {
  const list = waiting(accountId, now);
  if (!list.reports.length) return;
  for (const r of list.reports) if (r.at > now - DAY_MS) Object.assign(r, { reported: true, sent: false });
  writeLocal(KEY, list);
}

/** Sharing or fault details switched off: what is not sent stays unsent, so it goes */
export function dropReports(): void {
  removeLocal(KEY);
}

const same = (a: FaultReport, b: FaultReport) =>
  a.at === b.at && a.kind === b.kind && a.name === b.name && a.where === b.where && a.generation === b.generation;

let sending = false;

/**
 * Sends the reports not sent yet, FAULT_REPORTS_PER_UPLOAD a request. A report the server refuses as invalid is
 * dropped; any other failure leaves the rest for the next fault, start or return online.
 */
export async function sendReports(
  accountId: string,
  context: FaultReportContext,
  fetchFn: typeof fetch = fetch,
  now = Date.now()
): Promise<'sent' | 'nothing' | 'failed'> {
  if (sending || !connection.online) return 'nothing';
  sending = true;
  try {
    let outcome: 'sent' | 'nothing' = 'nothing';
    for (;;) {
      const batch = waiting(accountId, now)
        .reports.filter((r) => !r.sent)
        .slice(0, FAULT_REPORTS_PER_UPLOAD)
        .map(({ sent: _, ...report }) => report);
      if (!batch.length) return outcome;
      const upload: FaultReportUpload = { accountId, context, reports: batch };
      const res = await fetchFn(ENDPOINT, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(upload),
        keepalive: true
      }).catch(() => null);
      if (!res || (!res.ok && res.status !== 400)) return 'failed';
      // Read again: a fault may have been kept while the request was out
      const list = waiting(accountId, now);
      for (const r of list.reports) if (batch.some((b) => same(b, r))) r.sent = true;
      if (!writeLocal(KEY, list)) return 'failed';
      outcome = 'sent';
    }
  } finally {
    sending = false;
  }
}
