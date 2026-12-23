/**
 * How the Worker talks to an account's learner store: one private request built from scratch, the scheduled
 * store maintenance, and the reset of the deploy check's test account.
 */
import { DAY_MS } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { HttpError } from '../http.ts';
import { requirePublisher } from '../release/publication.ts';
import { isStaging } from '@fluent/shared/test-site';
import { forgetAccount } from '../usage/usage-tally.ts';

export function sendToStore(
  env: Env,
  id: string,
  action:
    | 'saved'
    | 'sync'
    | 'usage'
    | 'usage-summary'
    | 'usage-reports'
    | 'remove'
    | 'reset'
    | 'erase'
    | 'copy'
    | 'open'
    | 'logout'
    | 'logout-all'
    | 'remove-key'
    | 'demote'
    | 'check'
    | 'block',
  request?: Request,
  now = Date.now(),
  extra: Record<string, string> = {}
) {
  const store = env.LEARNERS.get(env.LEARNERS.idFromName(id));
  // Construct the private request from scratch. Never forward cookies, paths or routing headers.
  return store.fetch('https://learner/' + action, {
    method: 'POST',
    headers: { ...extra, account: id, time: String(now) },
    body: request?.body
  });
}

export async function maintainStores(env: Env, now = Date.now()) {
  const removals = await env.DB.prepare('SELECT user_id FROM store_removals LIMIT 5').all<{ user_id: string }>();
  for (const { user_id } of removals.results) {
    const result = await sendToStore(env, user_id, 'remove');
    if (result.ok && (await forgetAccount(env, user_id)))
      await env.DB.prepare('DELETE FROM store_removals WHERE user_id=?').bind(user_id).run();
  }
  await env.DB.prepare(
    `DELETE FROM progress_batches WHERE rowid IN (
    SELECT b.rowid FROM progress_moves m JOIN progress_batches b ON b.user_id=m.user_id AND b.seq<=m.through_seq
    WHERE m.verified_at<? AND m.through_seq>0 LIMIT 500)`
  )
    .bind(now - 30 * DAY_MS)
    .run();
  // Accounts with no returning phone also need a verified copy.
  const next = await env.DB.prepare(
    `SELECT b.user_id FROM progress_batches b LEFT JOIN progress_moves m ON m.user_id=b.user_id
   WHERE b.seq=1 AND m.verified_at IS NULL LIMIT 1`
  ).first<{ user_id: string }>();
  if (next) await sendToStore(env, next.user_id, 'copy', undefined, now);
}

export async function resetCheckAccount(request: Request, env: Env, url: URL) {
  if (!isStaging(url.hostname)) throw new HttpError(404, 'NOT_FOUND');
  await requirePublisher(request, env);
  const account = await env.DB.prepare(
    "SELECT id FROM users WHERE email='site-check@example.com' AND role='learner'"
  ).first<{ id: string }>();
  if (!account) throw new HttpError(404, 'NOT_FOUND');
  return sendToStore(env, account.id, 'reset');
}
