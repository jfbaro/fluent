/**
 * The D1 statements of a sign-in code's life (decisions 0240 and 0262): create the challenge, retire the one it
 * replaces, and tell whether its email may already have arrived.
 */
import type { Env } from '../env.ts';

export const CODE_TTL_MS = 600_000;

export function challenge(
  env: Env,
  id: string,
  emailMac: string,
  userId: string | null,
  mac: string,
  relay: string | null,
  now: number,
  invitation: string | null,
  pending: boolean
) {
  // A negative deadline is never valid, even to a Worker on the previous release.
  return env.DB.prepare(
    `INSERT INTO otp_challenges(id,email_mac,user_id,code_mac,relay_code,expires_at,created_at,invitation_id)
    SELECT ?1,?2,?3,?4,?5,?6,?7,?8 WHERE ?9=0 OR EXISTS (SELECT 1 FROM mail_queue WHERE id=?1)`
  ).bind(id, emailMac, userId, mac, relay, pending ? -1 : now + CODE_TTL_MS, now, invitation, pending ? 1 : 0);
}

/** First statement of the pair. Only retire an old code if its successor will be inserted. */
export function keepPrevious(env: Env, emailMac: string, now: number, reservation: string | null) {
  return env.DB.prepare(
    `UPDATE otp_challenges SET consumed_at=?1,relay_code=NULL WHERE email_mac=?2 AND consumed_at IS NULL
    AND (?3 IS NULL OR EXISTS (SELECT 1 FROM mail_queue WHERE id=?3))
    AND id NOT IN (SELECT id FROM otp_challenges WHERE email_mac=?2 AND consumed_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT 1)`
  ).bind(now, emailMac, reservation);
}

/**
 * A pending code whose email is with Resend, or may be: mail in the queue keeps a lease only while it is being sent
 * or when nobody knows whether Resend took it (0262, R274). The person may hold that code before Resend's answer.
 */
export const MAY_HAVE_ARRIVED = `(expires_at=-1 AND id IN (SELECT id FROM mail_queue WHERE lease IS NOT NULL))`;

/** Only IDs and fingerprints participate in the checks. A successful sign-in closes outstanding requests. */
export const codeMail = {
  /** Mail in `queue` (the table or its alias) whose code can still be used by someone who may sign in */
  wanted: (queue = 'mail_queue') => `EXISTS (SELECT 1 FROM otp_challenges c LEFT JOIN users u ON u.id=c.user_id
     WHERE c.id=${queue}.id AND c.consumed_at IS NULL AND c.expires_at=-1 AND (c.user_id IS NULL OR u.status!='blocked'))`,
  sent(env: Env, lease: string, now: number) {
    return env.DB.prepare(
      `UPDATE otp_challenges SET expires_at=? WHERE consumed_at IS NULL AND expires_at=-1
      AND id IN (SELECT id FROM mail_queue WHERE lease=?)`
    ).bind(now + CODE_TTL_MS, lease);
  }
};
