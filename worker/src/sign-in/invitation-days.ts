/**
 * Days of use that earn a member invitations (decision 0212): the rules, the next award, and one award per day.
 */
import { DAY_MS } from '@fluent/shared/time';
import type { InvitationRules } from '@fluent/shared/invitations';
import type { Env } from '../env.ts';
import { recentSettings } from '../operations/settings.ts';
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
/** The columns of `users` a visit starts from */
export const VISIT_COLUMNS = 'invitation_day AS day,invitation_bits AS bits,invitation_balance AS balance';

/**
 * Notes a learner's first visit of the day. Indexed by primary key. Compares the day again at commit so two sessions
 * can never award twice. True when this visit was the one noted, which also marks the account as seen now.
 */
export async function visit(env: Env, userId: string, now: number, known?: VisitBalance): Promise<boolean> {
  const day = Math.floor(now / DAY_MS);
  const member =
    known ??
    (await env.DB.prepare(
      `SELECT ${VISIT_COLUMNS} FROM users
 WHERE id=? AND role='learner' AND status='active' AND (invitation_day IS NULL OR invitation_day<?)`
    )
      .bind(userId, day)
      .first<VisitBalance>());
  if (!member) return false;
  const next = nextVisit(member, day, (await recentSettings(env)).invitationRules);
  if (!next) return false;
  const saved = await env.DB.prepare(
    `UPDATE users SET last_seen_at=?, invitation_bits=?, invitation_day=?, invitation_balance=invitation_balance+?,
 invitation_earned_at=CASE WHEN ?>0 THEN ? ELSE invitation_earned_at END
 WHERE id=? AND invitation_day IS ? AND status='active'`
  )
    .bind(now, next.bits, day, next.grant, next.grant, now, userId, member.day)
    .run();
  if (saved.meta.changes && next.grant) await countEvent(env, 'invitation.extraGiven', now);
  return saved.meta.changes > 0;
}
