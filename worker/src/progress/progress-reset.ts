/**
 * An administrator's Reset progress (decision 0402): the account's saved progress is erased and a new reset is
 * recorded in its learner store, so every phone of the account erases its own copy once and nothing it still holds
 * is stored again. The account, its sessions, invitations, submissions and usage statistics stay.
 */
import type { Env } from '../env.ts';
import { HttpError } from '../http.ts';
import { sendToStore } from '../learner-store/store-client.ts';

/** Erases one account's progress and returns its address for the audit trail. Repeating it is harmless. */
export async function resetProgress(env: Env, id: string, now = Date.now()): Promise<string> {
  const account = await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(id).first<{ email: string }>();
  if (!account) throw new HttpError(404, 'NOT_FOUND', 'This account no longer exists.');
  // The store first: from this moment no phone can save what it held before
  const store = await sendToStore(env, id, 'erase', undefined, now);
  if (!store.ok) throw new HttpError(503, 'PROGRESS_UNAVAILABLE', 'The progress could not be reset. Try again.');
  // The copy D1 kept from before the learner stores and its upload count are never read again (0234): they go too
  await env.DB.batch([
    env.DB.prepare('DELETE FROM progress_batches WHERE user_id=?').bind(id),
    env.DB.prepare('DELETE FROM rate_limits WHERE bucket=?').bind('progress:' + id)
  ]);
  return account.email;
}
