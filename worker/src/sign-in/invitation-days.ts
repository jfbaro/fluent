/**
 * Days of use that earn a member invitations (decision 0212): the rules, the next award, and one award per day.
 */
import { DAY_MS } from '@fluent/shared/time';
import type { InvitationRules } from '@fluent/shared/invitations';
import type { Env } from '../env.ts';
import { countEvent } from './protection.ts';

export interface VisitBalance {
  day: number | null;
  bits: string;
  balance: number;
}
export function nextVisit(account: VisitBalance, day: number, rules: InvitationRules) {
  if (account.day !== null && account.day >= day) return null;
  const elapsed = account.day === null ? 90 : Math.min(90, day - account.day);
  const history = BigInt.asUintN(90, (BigInt('0x' + account.bits) << BigInt(elapsed)) | 1n);
  let recent = BigInt.asUintN(rules.window, history);
  let days = 0;
  while (recent) {
    days++;
    recent &= recent - 1n;
  }
  const grant = days < rules.days ? 0 : Math.max(0, Math.min(rules.award, rules.cap - account.balance));
  return { bits: grant ? '0' : history.toString(16), grant };
}
export async function invitationRules(env: Env): Promise<InvitationRules> {
  const value = await env.DB.prepare("SELECT value FROM app_settings WHERE key='invitationRules'").first<{
    value: string;
  }>();
  return JSON.parse(value!.value);
}
/** Indexed by primary key. Compare the day again at commit so two sessions can never award twice. */
export async function visit(env: Env, userId: string, now: number, known?: VisitBalance, touch = false) {
  const day = Math.floor(now / DAY_MS);
  const member =
    known ??
    (await env.DB.prepare(
      `SELECT invitation_day AS day, invitation_bits AS bits, invitation_balance AS balance
 FROM users WHERE id=? AND role='learner' AND status='active' AND (invitation_day IS NULL OR invitation_day<?)`
    )
      .bind(userId, day)
      .first<VisitBalance>());
  if (!member) return;
  const next = nextVisit(member, day, await invitationRules(env));
  if (!next) return;
  const saved = await env.DB.prepare(
    `UPDATE users SET last_seen_at=COALESCE(?,last_seen_at), invitation_bits=?, invitation_day=?, invitation_balance=invitation_balance+?,
 invitation_earned_at=CASE WHEN ?>0 THEN ? ELSE invitation_earned_at END
 WHERE id=? AND invitation_day IS ? AND status='active'`
  )
    .bind(touch ? now : null, next.bits, day, next.grant, next.grant, now, userId, member.day)
    .run();
  if (saved.meta.changes && next.grant) await countEvent(env, 'invitation.extraGiven', now);
}
