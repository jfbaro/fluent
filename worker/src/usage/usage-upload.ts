/**
 * A phone's daily summaries on their way in (docs/decisions/0011-usage-statistics.md and 0570).
 *
 *   POST /api/v1/usage   a learner's phone uploads its daily summaries
 *
 * The account's own store checks and keeps them. Each (account, install, day) keeps only its highest revision, so
 * retries and repeated uploads of a day that is still growing are harmless. Faults (decision 0116) arrive inside the
 * days; while the owner has their details switched off, they are dropped here and the answer tells phones to stop.
 */
import {
  USAGE_BUSY_RETRY_S,
  USAGE_KEEP_UNSENT_DAYS,
  USAGE_MAX_BODY_BYTES,
  USAGE_MAX_DAYS_PER_UPLOAD,
  sanitizeDay,
  type UsageUploadResult
} from '@fluent/shared/usage';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { browserAndSystem } from '@fluent/shared/user-agent';
import type { Env } from '../env.ts';
import { afterAnswer, HttpError, readJson } from '../http.ts';
import { backgroundLoad } from '../operations/high-load.ts';
import { recentSettings } from '../operations/settings.ts';
import { countEvent } from '../sign-in/protection.ts';
import { withSession } from '../sign-in/sessions.ts';
import type { CheckedUpload } from './usage-store.ts';

const INSTALL_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Asks a phone to send its statistics later, after a time drawn in USAGE_BUSY_RETRY_S (decision 0480). Statistics are
 * what can wait best, so they are the first to wait when Fluent is under high load or cannot keep them now.
 */
export function comeBackLater(random = Math.random()): HttpError {
  const [least, most] = USAGE_BUSY_RETRY_S;
  const seconds = Math.round(least + (most - least) * random);
  return new HttpError(503, 'BUSY', 'Statistics wait while Fluent is busy.', seconds);
}

export async function receiveUsage(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  // Before the session and the store are asked, so a busy site spends nothing on statistics
  if (ctx && backgroundLoad(env, ctx)) throw comeBackLater();
  const answer = await withSession(request, env, 'usage', Date.now(), {
    // The browser and system come from the upload's own header (decision 0116), so no phone carries a parser for them
    agent: request.headers.get('User-Agent') ?? '',
    diagnostics: (await recentSettings(env)).diagnostics ? '1' : '0'
  });
  if (answer.status !== 503) return answer;
  // The phone keeps its days and comes back in its own time; the owner still sees that something failed
  afterAnswer(ctx, countEvent(env, 'server.error'));
  throw comeBackLater();
}

/** Checks an upload inside the account's store: the days to keep, and what to answer the phone */
export async function usageRequest(
  request: Request,
  accountId: string,
  now: number
): Promise<CheckedUpload & { answer: UsageUploadResult }> {
  const body = await readJson<{ accountId?: unknown; installId?: unknown; days?: unknown }>(
    request,
    USAGE_MAX_BODY_BYTES
  );
  if (body.accountId !== accountId)
    throw new HttpError(409, 'ACCOUNT_MISMATCH', 'These statistics belong to another account.');
  if (typeof body.installId !== 'string' || !INSTALL_RE.test(body.installId))
    throw new HttpError(400, 'INVALID_INSTALL');
  if (!Array.isArray(body.days) || !body.days.length || body.days.length > USAGE_MAX_DAYS_PER_UPLOAD)
    throw new HttpError(400, 'INVALID_DAYS');

  const agent = request.headers.get('agent') ?? '';
  const diagnostics = request.headers.get('diagnostics') === '1';
  // Days are UTC days (decision 0015). Device clocks drift; a day more than one day ahead of the server, or older
  // than the device keeps, is refused.
  const latest = utcDay(now + DAY_MS);
  const earliest = utcDay(now - USAGE_KEEP_UNSENT_DAYS * DAY_MS);
  const accepted: UsageUploadResult['accepted'] = [];
  const days: CheckedUpload['days'] = [];
  for (const entry of body.days as { day?: unknown; revision?: unknown; data?: unknown }[]) {
    const data = sanitizeDay(entry?.data);
    const revision = entry?.revision;
    if (!data || data.day !== entry.day || typeof revision !== 'number' || !Number.isInteger(revision) || revision < 1)
      continue;
    // Also a day outside the period is acknowledged, so the device stops sending it
    accepted.push({ day: data.day, revision });
    if (data.day > latest || data.day < earliest) continue;
    if (!diagnostics) delete data.faults;
    data.context = { ...data.context, ...browserAndSystem(agent, data.context.platform) };
    days.push({ day: data.day, revision, data });
  }
  return { installId: body.installId, days, answer: { accepted, diagnostics } };
}
