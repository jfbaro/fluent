/** People in the admin: who has an account, inviting one more, a role or a block changed, and a test account made new */
import type { UsersPage } from '@fluent/shared/api';
import { isTestSite } from '@fluent/shared/test-site';
import { randomId } from '../crypto.ts';
import type { Env, User } from '../env.ts';
import { HttpError, json, readJson } from '../http.ts';
import { sendToStore } from '../learner-store/store-client.ts';
import { recordEvent } from '../operations/audit.ts';
import { startAsNew } from '../progress/start-as-new.ts';
import { accountByEmail, normalizeEmail } from '../sign-in/auth.ts';
import { listPeople } from './admin-lists.ts';

export async function people(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const page: UsersPage = await listPeople(env, url.searchParams);
  return json(isTestSite(url.hostname) ? { ...page, startsAsNew: true } : page);
}

export async function invitePerson(request: Request, env: Env, admin: User): Promise<Response> {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const role = body.role === 'admin' ? 'admin' : 'learner';
  if (!email) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
  const existing = await accountByEmail(env, email);
  if (existing)
    throw new HttpError(
      409,
      'ALREADY_LISTED',
      existing.status === 'blocked'
        ? 'This address is blocked. Unblock it instead.'
        : 'This address already has an account.'
    );
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO users (id, email, role, status, invited_by, created_at, updated_at) VALUES (?, ?, ?, 'invited', ?, ?, ?)`
  )
    .bind(randomId(), email, role, admin.id, now, now)
    .run();
  await recordEvent(env, admin.email, 'user.invite', { email, role });
  return json({ invited: email }, 201);
}

/** Staging and local only: the account's saved progress goes now, and each of its phones starts as new (0402) */
export async function startPersonAsNew(request: Request, env: Env, admin: User, id: string): Promise<Response> {
  const email = await startAsNew(env, new URL(request.url).hostname, id);
  await recordEvent(env, admin.email, 'user.startAsNew', { id, email });
  return json({ started: id });
}

/** A new role, a block or an unblock. Losing a role or being blocked ends the person's sessions, which their store holds. */
export async function updatePerson(request: Request, env: Env, admin: User, id: string): Promise<Response> {
  const { role, status } = await readJson(request);
  if (id === admin.id && (status === 'blocked' || role === 'learner'))
    throw new HttpError(409, 'SELF_LOCKOUT', 'You cannot remove your own administrator access.');
  const now = Date.now();
  const endSessions = async (change: 'demote' | 'block') => {
    const result = await sendToStore(env, id, change, undefined, now);
    if (!result.ok) throw new HttpError(503, 'SESSION_UNAVAILABLE');
  };
  if (role === 'admin')
    await env.DB.prepare(`UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?`).bind(now, id).run();
  else if (role === 'learner') await endSessions('demote');
  if (status === 'blocked') await endSessions('block');
  else if (status === 'active')
    // Unblocking: the person signs in again with a new code.
    await env.DB.prepare(`UPDATE users SET status = 'active', updated_at = ? WHERE id = ? AND status = 'blocked'`)
      .bind(now, id)
      .run();
  await recordEvent(env, admin.email, 'user.update', { id, role, status });
  return json({ updated: id });
}
