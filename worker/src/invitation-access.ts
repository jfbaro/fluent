/** Invitation checks never look up an email. Only a verified, newly created account can spend a seat. */
import { invitationStatus, type Invitation, type InvitationStatus } from '@fluent/shared/invitations';
import { hmac, randomId } from './crypto.ts';
import type { Env } from './env.ts';
import { HttpError } from './http.ts';
import { countEvent, edgeAllows, exceededLimit, limitedNetwork, signUpSettings } from './protection.ts';

const HOUR = 3600000;
export async function invitationCode(env: Env, id: string) {
  const digest = await hmac(env.OTP_PEPPER, 'invitation:' + id);
  return (BigInt('0x' + digest) % 1000000000000n).toString().padStart(12, '0');
}
export const invitationMac = (env: Env, code: string) => hmac(env.OTP_PEPPER, 'invitation-lookup:' + code);
export async function inspectInvitation(
  request: Request,
  env: Env,
  code: unknown,
  now: number
): Promise<{ status: InvitationStatus; id?: string; seats?: boolean }> {
  const network = limitedNetwork(request, env);
  if (!(await edgeAllows(env.AUTH_LIMITER, network))) throw new HttpError(429, 'RATE_LIMITED');
  if (network) {
    const hash = await hmac(env.OTP_PEPPER, 'invitation-network:' + network);
    const blocked = await exceededLimit(env, [{ bucket: 'invitation:' + hash, max: 60, windowMs: HOUR }], now);
    if (blocked) throw new HttpError(429, 'RATE_LIMITED', undefined, blocked.retryAfter);
  }
  if (typeof code === 'string' && /^\d{12}$/.test(code)) {
    const row = await env.DB.prepare(
      `SELECT i.id,i.seats,i.seats_taken AS taken,i.cancelled_at AS cancelled,i.expires_at AS expires
 FROM invitations i JOIN users u ON u.id=i.inviter_id WHERE code_mac=? AND u.status='active'`
    )
      .bind(await invitationMac(env, code))
      .first<Invitation>();
    if (row) {
      const status = (await signUpSettings(env)).chosen === 'paused' ? 'paused' : invitationStatus(row, now);
      if (status === 'valid') return { status, id: row.id, seats: row.seats > 1 };
      return { status };
    }
  }
  await countEvent(env, 'invitation.notValid', now);
  return { status: 'invalid' };
}

// Both inserts bind the creation time in position four. CASE skips the indexed count when off.
const ROOM = `CASE WHEN coalesce((SELECT cast(value AS INTEGER) FROM app_settings WHERE key='signUpPace'),0)>0
 THEN (SELECT count(*) FROM users WHERE created_at>?4-60000 AND role='learner' AND status<>'invited') <
 (SELECT cast(value AS INTEGER) FROM app_settings WHERE key='signUpPace') ELSE 1 END`;

/** Only needed to explain a failed insert to an already verified newcomer. */
export async function paceReached(env: Env, now: number) {
  const row = await env.DB.prepare(`SELECT ${ROOM.replace('?4', '?1')} AS room`)
    .bind(now)
    .first<{ room: number }>();
  return row?.room === 0;
}

/** All predicates are checked in the inserting statement, inside the same transaction as the use.
 * A fresh account id gates every subsequent write, even when another phone just joined with this email. */
export async function createLearner(request: Request, env: Env, email: string, now: number, invitation: string | null) {
  const id = randomId();
  const origin = request.headers.get('CF-IPCountry');
  const country = origin && /^[A-Z]{2}$/.test(origin) ? origin : null;
  if (!invitation) {
    const created = await env.DB.prepare(
      `INSERT INTO users(id,email,role,status,country,created_at,updated_at)
 SELECT ?,?,'learner','active',?,?,? WHERE (SELECT value FROM app_settings WHERE key='signUp')='open'
 AND ${ROOM}
 ON CONFLICT(email) DO NOTHING`
    )
      .bind(id, email, country, now, now)
      .run();
    return !!created.meta.changes;
  }
  const network = limitedNetwork(request, env);
  const net = network ? await hmac(env.OTP_PEPPER, 'seat:' + invitation + ':' + network) : null;
  const [created, , taken] = await env.DB.batch<{ seats: number; seats_taken: number }>([
    env.DB.prepare(
      `INSERT INTO users(id,email,role,status,country,created_at,updated_at,invited_by)
 SELECT ?,?,'learner','active',?,?,?,i.inviter_id FROM invitations i JOIN users owner ON owner.id=i.inviter_id
 WHERE i.id=? AND owner.status='active' AND i.cancelled_at IS NULL AND i.expires_at>? AND i.seats_taken<i.seats
 AND (SELECT value FROM app_settings WHERE key='signUp') IN ('open','invitations')
 AND (i.seats=1 OR ? IS NULL OR (SELECT count(*) FROM invitation_uses WHERE invitation_id=i.id AND network_mac=? AND used_at>?)<3)
 AND ${ROOM}
 ON CONFLICT(email) DO NOTHING`
    ).bind(id, email, country, now, now, invitation, now, net, net, now - HOUR),
    env.DB.prepare(
      `INSERT INTO invitation_uses(invitation_id,user_id,used_at,network_mac)
 SELECT ?,id,?,? FROM users WHERE id=?`
    ).bind(invitation, now, net, id),
    env.DB.prepare(
      `UPDATE invitations SET seats_taken=seats_taken+1 WHERE id=? AND EXISTS(SELECT 1 FROM users WHERE id=?)
 RETURNING seats,seats_taken`
    ).bind(invitation, id),
    env.DB.prepare(
      `UPDATE users SET invitation_balance=invitation_balance-1
 WHERE id=(SELECT inviter_id FROM invitations WHERE id=? AND by_admin=0) AND EXISTS(SELECT 1 FROM users WHERE id=?)`
    ).bind(invitation, id)
  ]);
  if (!created?.meta.changes) return false;
  const seat = taken?.results[0];
  await countEvent(env, 'invitation.used', now);
  if (seat && Number(seat.seats) > 1) {
    await countEvent(env, 'invitation.seatTaken', now);
    if (seat.seats === seat.seats_taken) await countEvent(env, 'invitation.seatsFull', now);
  }
  return true;
}
