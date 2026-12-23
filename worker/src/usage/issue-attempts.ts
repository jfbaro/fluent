/**
 * Report an issue attempts (decision 0150): received from phones, kept to the fields Health shows, read by Admin.
 */
import type { IssueAttempt, IssueDetails } from '@fluent/shared/api';
import { DAY_MS, monthsBefore, utcDay } from '@fluent/shared/time';
import { emptyDay, sanitizeDay } from '@fluent/shared/usage';
import { browserAndSystem } from '@fluent/shared/user-agent';
import { requireUser } from '../sign-in/auth.ts';
import type { Env } from '../env.ts';
import { HttpError, json, readJson } from '../http.ts';
import { recentSettings } from '../operations/settings.ts';

/** Only bare UUIDs are taps. Keys for deliberate messages have their own prefix (0462). */
export function issueKey(id: unknown): string {
  if (typeof id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))
    throw new HttpError(400, 'INVALID_ATTEMPT');
  return id;
}

/** Reuse the usage allowlist, then keep only the fields shown in Health (0150). */
export function issueDetails(raw: unknown, agent: string, diagnostics: boolean): IssueDetails {
  const day = sanitizeDay({ ...emptyDay(utcDay()), context: raw, faults: (raw as IssueDetails)?.faults })!;
  const { release, platform, standalone, interfaceLanguage } = day.context;
  return {
    release,
    platform,
    standalone,
    interfaceLanguage,
    ...browserAndSystem(agent, platform),
    faults: diagnostics ? day.faults?.slice(0, 5) : undefined
  };
}

export async function receiveAttempt(request: Request, env: Env): Promise<Response> {
  const { id, accountId, at, details } = await readJson<Record<string, unknown>>(request, 4096);
  issueKey(id);
  const now = Date.now();
  let userId: string | null = null;
  let data: string | null = null;
  let time = Date.parse(utcDay(now));
  // Anonymous requests carry only a one-use retry key. Never read the session or User-Agent for them.
  if (accountId !== undefined) {
    const user = await requireUser(request, env);
    if (user.id !== accountId) throw new HttpError(409, 'ACCOUNT_MISMATCH');
    if (
      typeof at !== 'number' ||
      !Number.isSafeInteger(at) ||
      at < monthsBefore(now, 3) ||
      at > now + DAY_MS ||
      !details ||
      typeof details !== 'object'
    )
      throw new HttpError(400, 'INVALID_ATTEMPT');
    userId = user.id;
    time = at;
    data = JSON.stringify(
      issueDetails(details, request.headers.get('User-Agent') ?? '', (await recentSettings(env)).diagnostics)
    );
  }
  await env.DB.prepare(
    'INSERT INTO issue_attempts (id,attempted_at,user_id,details) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING'
  )
    .bind(id, time, userId, data)
    .run();
  return json({ accepted: true });
}

export async function recentAttempts(env: Env, from: string): Promise<IssueAttempt[]> {
  const since = Math.max(Date.parse(from), monthsBefore(Date.now(), 3));
  // Only anonymous taps share a row per day. Read each list in index order and
  // merge at most 100 from each, without sorting the full period in D1 (0462).
  const [named, anonymous] = await env.DB.batch([
    env.DB.prepare(
      `SELECT a.attempted_at AS at, u.email, a.details
       FROM issue_attempts a JOIN users u ON a.user_id=u.id
       WHERE a.attempted_at >= ? AND a.id NOT GLOB 'report:*'
       ORDER BY a.attempted_at DESC, a.rowid DESC LIMIT 100`
    ).bind(since),
    env.DB.prepare(
      `SELECT attempted_at AS at, COUNT(*) AS total FROM issue_attempts
       WHERE attempted_at >= ? AND user_id IS NULL
       GROUP BY attempted_at ORDER BY attempted_at DESC LIMIT 100`
    ).bind(since)
  ]);
  const taps = named!.results as { at: number; email: string; details: string }[];
  const days = anonymous!.results as { at: number; total: number }[];
  return [
    ...taps.map(({ at, email, details }) => ({ at, email, details: JSON.parse(details), total: 1 })),
    ...days.map(({ at, total }) => ({ at, total, email: null, details: null }))
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 100);
}
