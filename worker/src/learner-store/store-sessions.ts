/**
 * Sessions kept in the learner store (decision 0235): issue, look up, renew and revoke, each under the store's
 * input gate so a revoked session can never come back.
 */
import { HOUR_MS, utcDay } from '@fluent/shared/time';
import type { Env, User } from '../env.ts';
import { HttpError } from '../http.ts';
import { visit, VISIT_COLUMNS, type VisitBalance } from '../sign-in/invitation-days.ts';
import { SESSION_TTL_MS } from '../sign-in/sessions.ts';
import { SESSION_GRACE_MS, wakeInTime } from './store-alarm.ts';

type Session = {
  via: NonNullable<User['via']>;
  proved_at: number | null;
  last_seen_at: number;
  expires_at: number;
  revoked_at: number | null;
  email: string;
  role: User['role'];
};
const closed = () => new HttpError(401, 'SIGNED_OUT', 'Sign in to continue.');

/** Called at creation, revocation and by the alarm itself. Renewal can only move expiry later. */
export async function expireSessions(storage: DurableObjectStorage, now: number) {
  storage.sql.exec('DELETE FROM sessions WHERE coalesce(revoked_at,expires_at)<=?', now - SESSION_GRACE_MS);
  await wakeInTime(storage, now);
}

/** Run under the object input gate. A block cannot land between activation and issue. */
export async function issueSession(
  storage: DurableObjectStorage,
  env: Env,
  id: string,
  mac: string,
  via: string,
  key: string | null,
  now: number
) {
  // A passkey removed since it signed opens nothing (0534)
  const [activation] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET status='active',last_seen_at=?1,updated_at=?1
       WHERE id=?2 AND status IN ('invited','active')
       ${key ? 'AND EXISTS (SELECT 1 FROM passkeys WHERE id=?3 AND user_id=?2)' : ''} RETURNING email,role`
    ).bind(now, id, ...(key ? [key] : []))
  ]);
  const member = activation!.results[0] as User | undefined;
  if (!member) throw closed();
  storage.sql.exec(
    'INSERT INTO sessions(token_mac,via,last_seen_at,expires_at,email,role,proved_at,key_id) VALUES(?,?,?,?,?,?,?,?)',
    mac,
    via,
    now,
    now + SESSION_TTL_MS,
    member.email,
    member.role,
    now,
    key
  );
  await expireSessions(storage, now);
}

/**
 * Removes one of the account's passkeys and ends the sessions it opened, except the one asking (`mac`): the phone it
 * was on may be lost. Under the same gate as signing in, so a session it was opening is written before or refused.
 */
export async function removeKey(
  storage: DurableObjectStorage,
  env: Env,
  id: string,
  key: { id: string; profile: string },
  mac: string,
  now: number
) {
  await env.DB.prepare('DELETE FROM passkeys WHERE id=? AND user_id=? AND profile=?')
    .bind(key.id, id, key.profile)
    .run();
  storage.sql.exec(
    'UPDATE sessions SET revoked_at=? WHERE revoked_at IS NULL AND key_id=? AND token_mac<>?',
    now,
    key.id,
    mac
  );
  await expireSessions(storage, now);
}

/**
 * An administrator becomes a learner, and their admin passkeys and the sessions those opened end for good: being made
 * an administrator again starts from Google again (0535). Their other sessions go on, in the learner app only.
 */
export async function demote(storage: DurableObjectStorage, env: Env, id: string, now: number) {
  storage.sql.exec("UPDATE sessions SET revoked_at=? WHERE revoked_at IS NULL AND via='admin-passkey'", now);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET role='learner',updated_at=? WHERE id=?").bind(now, id),
    env.DB.prepare("DELETE FROM passkeys WHERE user_id=? AND profile='admin'").bind(id)
  ]);
  await expireSessions(storage, now);
}

export function liveSession(sql: SqlStorage, mac: string, now: number) {
  return sql
    .exec<Session>('SELECT * FROM sessions WHERE token_mac=? AND revoked_at IS NULL AND expires_at>?', mac, now)
    .toArray()[0];
}

/**
 * The active account as D1 has it, with this visit noted (decision 0571): one round trip to D1, or two on the first
 * visit of a day.
 */
async function memberNow(env: Env, id: string, now: number, touch: boolean, firstDay: boolean) {
  const seen = () =>
    env.DB.prepare("UPDATE users SET last_seen_at=? WHERE id=? AND status='active' RETURNING email,role")
      .bind(now, id)
      .first<User>();
  if (touch && !firstDay) return seen();
  const member = await env.DB.prepare(
    `SELECT email,role${firstDay ? ',' + VISIT_COLUMNS : ''} FROM users WHERE id=? AND status='active'`
  )
    .bind(id)
    .first<User & VisitBalance>();
  if (!member || !firstDay) return member;
  const noted = member.role === 'learner' && (await visit(env, id, now, member));
  if (!noted && touch) await seen();
  return member;
}

/** A cookie without a route must still be live in D1. Recheck under the same
 * gate as logout-all so a delayed lookup cannot recreate a revoked session. */
export async function identify(
  storage: DurableObjectStorage,
  env: Env,
  id: string,
  mac: string,
  now: number,
  headers: Headers
) {
  const sql = storage.sql;
  let session = liveSession(sql, mac, now);
  const legacy = headers.get('legacy') === '1';
  if (!session && legacy) {
    if (sql.exec('SELECT 1 FROM legacy_closed').toArray().length) throw closed();
    const old = await env.DB.prepare(
      `SELECT s.method AS via,s.last_seen_at,s.expires_at,u.email,u.role FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE s.token_mac=? AND s.user_id=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.status='active'`
    )
      .bind(mac, id, now)
      .first<Session>();
    if (!old) throw closed();
    sql.exec(
      'INSERT OR IGNORE INTO sessions(token_mac,via,last_seen_at,expires_at,email,role) VALUES(?,?,?,?,?,?)',
      mac,
      old.via,
      old.last_seen_at,
      old.expires_at,
      old.email,
      old.role
    );
    await expireSessions(storage, now);
    session = liveSession(sql, mac, now);
  }
  if (!session) throw closed();
  const touch = now - session.last_seen_at >= HOUR_MS;
  const firstDay = utcDay(session.last_seen_at) !== utcDay(now);
  if (touch || firstDay || headers.get('fresh') === '1' || session.role === 'admin') {
    const member = await memberNow(env, id, now, touch, firstDay);
    if (!member) throw closed();
    if (touch || member.role !== session.role || firstDay) {
      sql.exec(
        'UPDATE sessions SET email=?,role=?,last_seen_at=?,expires_at=? WHERE token_mac=?',
        member.email,
        member.role,
        touch || firstDay ? now : session.last_seen_at,
        touch || firstDay ? now + SESSION_TTL_MS : session.expires_at,
        mac
      );
      session.role = member.role;
      session.email = member.email;
    }
  }
  const user: User = {
    id,
    email: session.email,
    role: session.role,
    status: 'active',
    via: session.via,
    provedAt: session.proved_at ?? undefined,
    session: mac
  };
  return { user, renew: touch || (firstDay && !legacy) };
}

export async function revoke(
  storage: DurableObjectStorage,
  env: Env,
  id: string,
  mac: string,
  action: string,
  now: number
) {
  const all = action !== '/logout';
  const block = action === '/block';
  const statements = [
    env.DB.prepare(
      'UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND (? OR token_mac=?)'
    ).bind(now, id, Number(all), mac)
  ];
  if (block) statements.push(env.DB.prepare("UPDATE users SET status='blocked',updated_at=? WHERE id=?").bind(now, id));
  // Fail closed. If D1 refuses the block the caller sees an error, never a false confirmation.
  storage.transactionSync(() => {
    // All new sessions are routed. No legacy cookie can survive logout-all
    // and reappear, even if the D1 write fails or its acknowledgement is lost.
    if (all) storage.sql.exec('INSERT OR IGNORE INTO legacy_closed VALUES(1)');
    storage.sql.exec(
      'UPDATE sessions SET revoked_at=? WHERE revoked_at IS NULL AND (? OR token_mac=?)',
      now,
      Number(all),
      mac
    );
  });
  await env.DB.batch(statements);
  await expireSessions(storage, now);
}
