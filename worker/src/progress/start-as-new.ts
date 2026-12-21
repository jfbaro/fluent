/**
 * An administrator makes an account start as new (decision 0402), on staging and a local Worker only, to see and test
 * what someone new sees. The saved progress goes and the request is recorded in the account's learner store, so every
 * phone of the account empties its own copy once and nothing it still holds is stored again. The account, its
 * invitations, submissions and usage statistics stay.
 */
import { isTestSite } from '@fluent/shared/test-site';
import type { Env } from '../env.ts';
import { HttpError } from '../http.ts';
import { sendToStore } from '../learner-store/store-client.ts';

/** Returns the account's address for the audit trail. Repeating it is harmless. Production answers 404. */
export async function startAsNew(env: Env, hostname: string, id: string, now = Date.now()): Promise<string> {
  if (!isTestSite(hostname)) throw new HttpError(404, 'NOT_FOUND');
  const account = await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(id).first<{ email: string }>();
  if (!account) throw new HttpError(404, 'NOT_FOUND', 'This account no longer exists.');
  // The store first: from this moment no phone can save what it held before
  const store = await sendToStore(env, id, 'erase', undefined, now);
  if (!store.ok) throw new HttpError(503, 'PROGRESS_UNAVAILABLE', 'The account could not start as new. Try again.');
  // The copy D1 kept from before the learner stores and its upload count are never read again (0234): they go too
  await env.DB.batch([
    env.DB.prepare('DELETE FROM progress_batches WHERE user_id=?').bind(id),
    env.DB.prepare('DELETE FROM rate_limits WHERE bucket=?').bind('progress:' + id)
  ]);
  return account.email;
}
