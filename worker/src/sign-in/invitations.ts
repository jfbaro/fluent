/**
 * Invitations (decisions 0157 and 0214): a member's balance, creating, listing and cancelling invitations, and the
 * history Admin shows in People.
 */
import { DAY_MS } from '@fluent/shared/time';
import { INTERFACE_LANGUAGES, type InterfaceLanguage } from '@fluent/shared/api';
import { invitationStatus, type Invitation, type Invitations } from '@fluent/shared/invitations';
import type { Env, User } from '../env.ts';
import { invitationCode, invitationMac } from './invitation-access.ts';
import { signUpSettings, countEvent } from './protection.ts';
import { recordEvent } from '../operations/audit.ts';
import { HttpError, json, readJson, str } from '../http.ts';
import { randomId } from '../crypto.ts';

const PAGE = 30;
const reserved = `(SELECT count(*) FROM invitations WHERE inviter_id=u.id AND by_admin=0 AND seats_taken=0 AND cancelled_at IS NULL AND expires_at>?)`;
export async function balance(env: Env, id: string, now: number) {
  const row = await env.DB.prepare(
    `SELECT invitation_balance-${reserved} AS available, invitation_earned_at AS earned
 FROM users u WHERE id=?`
  )
    .bind(now, id)
    .first<{ available: number; earned: number | null }>();
  if (!row) throw new HttpError(404, 'NOT_FOUND');
  return row;
}
async function create(env: Env, user: User, admin: boolean, request: Request, now: number) {
  const body = await readJson(request);
  const { language, seats = 1, days = 30 } = body;
  const note = admin ? str(body.note, 60) : null;
  if (
    !INTERFACE_LANGUAGES.includes(language as InterfaceLanguage) ||
    typeof seats !== 'number' ||
    !Number.isInteger(seats) ||
    seats < 1 ||
    seats > 50 ||
    typeof days !== 'number' ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 30 ||
    (seats === 1 && days !== 30) ||
    (!admin && (seats !== 1 || body.note)) ||
    (body.note && !note)
  )
    throw new HttpError(400, 'INVALID_INVITATION');
  const id = randomId();
  const mac = await invitationMac(env, await invitationCode(env, id));
  // Reserve only if there is room at commit, including invitations just sent from another phone.
  const result = await env.DB.prepare(
    `INSERT INTO invitations(id,code_mac,inviter_id,by_admin,note,language,created_at,expires_at,seats)
 SELECT ?,?,u.id,?,?,?,?,?,? FROM users u WHERE u.id=? AND u.status='active' AND
 ((?=1 AND u.role='admin') OR (?=0 AND (SELECT value FROM app_settings WHERE key='signUp')='invitations'
 AND u.invitation_balance>${reserved}))`
  )
    .bind(id, mac, +admin, note, language, now, now + days * DAY_MS, seats, user.id, +admin, +admin, now)
    .run();
  if (!result.meta.changes) throw new HttpError(409, 'NO_INVITATIONS');
  if (admin) await recordEvent(env, user.email, 'invitation.create', { id, seats, days });
  await countEvent(env, 'invitation.created', now);
  return id;
}

async function list(env: Env, id: string, now: number, params: URLSearchParams, admin: boolean) {
  const before = params.get('before');
  const time = Number(params.get('time') ?? Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(time)) throw new HttpError(400, 'INVALID_REQUEST');
  const rows = await env.DB.prepare(
    `SELECT id,language,CASE WHEN ? THEN note END AS note,created_at AS created,expires_at AS expires,
 cancelled_at AS cancelled,seats,seats_taken AS taken FROM invitations
 WHERE inviter_id=? AND by_admin=? AND (created_at,id)<(?,?) ORDER BY created_at DESC,id DESC LIMIT ?`
  )
    .bind(+admin, id, +admin, time, before ?? '', PAGE + 1)
    .all<Invitation>();
  const items = rows.results.slice(0, PAGE);
  const used = items.filter((item) => item.taken);
  if (used.length) {
    const people = await env.DB.batch<Invitation['people'][number]>(
      used.map((item) =>
        env.DB.prepare(
          `SELECT CASE WHEN ? THEN u.id ELSE '' END AS id, CASE WHEN ? THEN u.status='blocked' END AS blocked,u.email,s.used_at AS used FROM invitation_uses s JOIN users u ON u.id=s.user_id WHERE s.invitation_id=? ORDER BY s.used_at`
        ).bind(+admin, +admin, item.id)
      )
    );
    used.forEach((item, index) => {
      item.people = people[index]!.results;
    });
  }
  for (const item of items) {
    item.people ??= [];
    item.code = invitationStatus(item, now) === 'valid' ? await invitationCode(env, item.id) : '';
  }
  return { items, more: rows.results.length > PAGE };
}

export async function handleInvitations(request: Request, env: Env, user: User, admin: boolean, id?: string) {
  const now = Date.now();
  const params = new URL(request.url).searchParams;
  let created: string | undefined;
  if (request.method === 'POST' && !id) created = await create(env, user, admin, request, now);
  else if (request.method === 'PATCH' && admin && id) {
    const { seats } = await readJson(request);
    if (typeof seats !== 'number' || !Number.isInteger(seats) || seats < 2 || seats > 50)
      throw new HttpError(400, 'INVALID_INVITATION');
    const result = await env.DB.prepare(
      `UPDATE invitations SET seats=? WHERE id=? AND inviter_id=? AND by_admin=1 AND
 seats>1 AND seats=? AND cancelled_at IS NULL AND expires_at>?`
    )
      .bind(seats, id, user.id, seats - 1, now)
      .run();
    if (!result.meta.changes) throw new HttpError(409, 'INVITATION_ENDED');
    await recordEvent(env, user.email, 'invitation.extend', { id, seats });
    return json({ seats, code: await invitationCode(env, id) });
  } else if (request.method === 'DELETE' && id) {
    const result = await env.DB.prepare(
      `UPDATE invitations SET cancelled_at=? WHERE id=? AND inviter_id=? AND by_admin=? AND
 cancelled_at IS NULL AND expires_at>? AND seats_taken<seats`
    )
      .bind(now, id, user.id, +admin, now)
      .run();
    if (!result.meta.changes) throw new HttpError(409, 'INVITATION_ENDED');
    if (admin) await recordEvent(env, user.email, 'invitation.end', { id });
  } else if (request.method !== 'GET' || id) throw new HttpError(404, 'NOT_FOUND');
  const [info, settings, rows] = await Promise.all([
    balance(env, user.id, now),
    signUpSettings(env),
    list(env, user.id, now, params, admin)
  ]);
  const result: Invitations = { ...info, mode: settings.chosen, ...rows };
  return json({ ...result, created }, created ? 201 : 200);
}

/** For People, never return someone else's live codes or private admin notes. */
export async function memberHistory(env: Env, id: string) {
  const now = Date.now();
  const owner = await env.DB.prepare(
    `SELECT p.email AS email, EXISTS(SELECT 1 FROM invitation_uses WHERE user_id=u.id) AS linked
 FROM users u LEFT JOIN users p ON p.id=u.invited_by WHERE u.id=?`
  )
    .bind(id)
    .first<{ email: string | null; linked: number }>();
  if (!owner) throw new HttpError(404, 'NOT_FOUND');
  const people = await env.DB.prepare(
    `SELECT email,id FROM users WHERE invited_by=? ORDER BY created_at DESC LIMIT 100`
  )
    .bind(id)
    .all();
  const totals = await env.DB.prepare(
    `SELECT COALESCE(sum(seats_taken),0) AS used,COALESCE(sum(cancelled_at IS NULL AND expires_at>? AND seats_taken<seats),0) AS waiting FROM invitations WHERE inviter_id=?`
  )
    .bind(now, id)
    .first();
  return json({ ...(await balance(env, id, now)), ...totals, owner, people: people.results });
}
