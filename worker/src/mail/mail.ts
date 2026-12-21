/** One entry point and one leased consumer, including retries. See decision 0240. */
import { DAY_MS, HOUR_MS, utcDay, pause } from '@fluent/shared/time';
import { signal } from '../operations/alerts.ts';
import { codeMail } from '../sign-in/code-mail.ts';
import { randomId, sha256Hex } from '../crypto.ts';
import type { Env } from '../env.ts';
import { seal, unseal } from './mail-envelope.ts';
import { errorName, postMail, type OutgoingEmail } from './resend.ts';

const LEASE = 30_000;
const BATCH = 100;
/** How long a delivery run with nothing to send waits before it looks again, just over Resend's one-second window */
const IDLE_LOOK_AGAIN_MS = 1005;
type Delivery =
  | { status: 'sent' }
  | { status: 'queued'; waitSeconds: number }
  | { status: 'later'; reason: 'quota'; retryAfterSeconds: number };
type Ticket = { id: string; addressMac: string | null; newAddress: boolean; prepare?: D1PreparedStatement[] };
interface Job {
  id: string;
  envelope: string;
  created_at: number;
  attempts: number;
  plain: number;
  new_address: number;
  address_mac: string | null;
}
interface State {
  quota_until: number;
  last_delivery: number;
  last_wait: number;
  oldest: number | null;
  due: number | null;
}

function permit(env: Env, lease: string, now: number, direct: boolean) {
  // D1 serialises this reservation. Only the consumer may pass somebody who is ready to go. A retry that is not due
  // yet waits for its own time and holds nobody back (0262). Mail in flight is due only after its lease ends.
  return env.DB.prepare(
    `UPDATE mail_permits SET ready_at=?1+?2,holder=?3
    WHERE slot=(SELECT slot FROM mail_permits WHERE slot<=?4 AND ready_at<=?1 ORDER BY ready_at LIMIT 1)
    AND (SELECT quota_until FROM mail_state WHERE id=1)<=?1
    AND (?5=1 OR EXISTS (SELECT 1 FROM mail_queue WHERE due_at<=?1))
    AND (?5=0 OR (EXISTS (SELECT 1 FROM mail_queue WHERE id=?3)
      AND NOT EXISTS (SELECT 1 FROM mail_queue WHERE due_at<=?1 AND id!=?3)))
    RETURNING slot`
  ).bind(now, LEASE, lease, env.MAIL_SLOTS === 7 ? 7 : 1, direct ? 1 : 0);
}

function state(env: Env) {
  return env.DB.prepare(`SELECT quota_until,last_delivery,last_wait,
 (SELECT min(created_at) FROM mail_queue) AS oldest,(SELECT min(due_at) FROM mail_queue) AS due FROM mail_state WHERE id=1`);
}

function estimate(row: State, now: number) {
  return Math.max(
    1,
    Math.ceil(
      Math.max(
        0,
        now - (row.oldest ?? now),
        (row.due ?? now) - now,
        row.last_delivery > now - 60_000 ? row.last_wait : 0
      ) / 1000
    )
  );
}

export async function pendingCode(env: Env, mac: string, now: number) {
  const row = await env.DB.prepare('SELECT created_at,due_at FROM mail_queue WHERE address_mac=?')
    .bind(mac)
    .first<{ created_at: number; due_at: number }>();
  return row ? Math.max(1, Math.ceil(Math.max(row.due_at - now, now - row.created_at) / 1000)) : 0;
}

export async function deliver(
  env: Env,
  mail: OutgoingEmail,
  ticket: Ticket,
  ctx?: ExecutionContext
): Promise<Delivery> {
  const { id, addressMac, newAddress, prepare = [] } = ticket;
  const envelope = await seal(env, id, mail);
  const now = Date.now();
  const [info, added, ...results] = await env.DB.batch<State>([
    state(env),
    env.DB.prepare(
      `INSERT INTO mail_queue(id,address_mac,envelope,created_at,due_at,new_address)
    SELECT ?1,?2,?3,?4,?4,?5 WHERE (SELECT quota_until FROM mail_state WHERE id=1)<=?4
    ON CONFLICT(address_mac) DO NOTHING RETURNING id`
    ).bind(id, addressMac, envelope, now, newAddress ? 1 : 0),
    ...prepare,
    permit(env, id, now, true),
    env.DB.prepare(
      `UPDATE mail_queue SET lease=?1,due_at=?2 WHERE id=?1
    AND EXISTS (SELECT 1 FROM mail_permits WHERE holder=?1) RETURNING id`
    ).bind(id, now + LEASE)
  ]);
  const before = info!.results[0]!;
  let waitSeconds = estimate(before, now);
  if (before.quota_until > now) return later(before.quota_until, now);
  if (added!.results.length && results.at(-1)!.results.length) {
    const result = await dispatch(
      env,
      id,
      [
        {
          id,
          envelope,
          created_at: now,
          attempts: 0,
          plain: 0,
          new_address: Number(newAddress),
          address_mac: addressMac
        }
      ],
      now,
      [mail],
      ctx
    );
    if (result.status !== 'queued') return result;
    waitSeconds = result.waitSeconds;
  }
  if (ctx) ctx.waitUntil(drainMail(env).catch(() => console.error('Mail will retry')));
  return { status: 'queued', waitSeconds };
}

function later(until: number, now: number): Delivery {
  return { status: 'later', reason: 'quota', retryAfterSeconds: Math.max(1, Math.ceil((until - now) / 1000)) };
}

async function dispatch(
  env: Env,
  lease: string,
  jobs: Job[],
  reserved: number,
  ready?: OutgoingEmail[],
  ctx?: ExecutionContext
): Promise<Delivery> {
  const db = env.DB;
  let sent = false,
    plain = false,
    quota = false,
    refused = false;
  const attempts = Math.max(...jobs.map((j) => j.attempts));
  try {
    const emails =
      ready ??
      (await Promise.all(
        jobs.map(async (j) => {
          const message = await unseal(env, j.id, j.envelope);
          if (j.plain) delete message.headers;
          return message;
        })
      ));
    const keys = jobs.map((j) => (j.address_mac ? 'sign-in-code/' : 'cap-reached/') + j.id + (j.plain ? '/plain' : ''));
    const key = keys.length === 1 ? keys[0]! : 'batch/' + (await sha256Hex(JSON.stringify(keys)));
    // Never use an old grant after a stalled read or after ownership could have changed.
    if (Date.now() - reserved >= LEASE - 10_000) return { status: 'queued', waitSeconds: 1 };
    const result = await postMail(env, emails, key);
    sent = result.ok;
    if (!sent) {
      const reason = await errorName(result);
      console.error('Mail attempt failed', result.status, reason);
      plain = result.status === 422;
      quota = reason === 'monthly_quota_exceeded' || reason === 'daily_quota_exceeded';
      // Resend sent nothing. A server error, or a key still being handled, leaves that unknown.
      refused = result.status < 500 && reason !== 'concurrent_idempotent_requests';
    }
  } catch (error) {
    // A lost reply goes back through the same pace. The log names the kind of failure, never a message or a payload.
    console.error('Mail attempt failed', error instanceof Error ? error.name : 'unknown');
  }
  const now = Date.now();
  const delay = Math.round((1000 + Math.random() * 1000) * 2 ** Math.min(attempts, 5));
  const quotaUntil = quota ? Math.min(now + HOUR_MS, (Math.floor(now / DAY_MS) + 1) * DAY_MS) : 0;
  const statements = [
    db.prepare('UPDATE mail_permits SET ready_at=?,holder=NULL WHERE holder=?').bind(now + 1001, lease)
  ];
  const event = (name: string, count: number) =>
    db
      .prepare(
        `INSERT INTO security_days(day,event,count) VALUES (?,?,?)
   ON CONFLICT(day,event) DO UPDATE SET count=count+excluded.count`
      )
      .bind(utcDay(now), name, count);
  if (sent) {
    const wait = now - Math.min(...jobs.map((j) => j.created_at));
    const newcomers = jobs.filter((j) => j.new_address);
    const existing = jobs.filter((j) => j.address_mac && !j.new_address);
    if (newcomers.length) statements.push(event('code.sentNew', newcomers.length));
    if (existing.length) statements.push(event('code.sentExisting', existing.length));
    statements.push(
      codeMail.sent(env, lease, now),
      db
        .prepare(
          `UPDATE mail_state SET last_delivery=?1,last_wait=?2,
       slow_at=CASE WHEN ?3 THEN ?1 WHEN busy_at<=?1-900000 THEN 0 ELSE slow_at END,
       busy_at=CASE WHEN ?2>=15000 THEN ?1 ELSE busy_at END WHERE id=1`
        )
        .bind(now, wait, Number(newcomers.some((j) => now - j.created_at > 60_000)))
    );
  } else {
    statements.push(event(quota ? 'email.quotaReached' : 'email.failed', 1));
    if (quota) statements.push(db.prepare('UPDATE mail_state SET quota_until=? WHERE id=1').bind(quotaUntil));
    // Mail that may have reached Resend keeps its lease: it goes again together, under the same key, so Resend never
    // sends it twice (R273), and its codes already work (R274). Mail Resend refused is free to go in any batch.
    else
      statements.push(
        db
          .prepare(
            `UPDATE mail_queue SET lease=CASE WHEN ?2 THEN NULL ELSE lease END,attempts=attempts+1,due_at=?1,
           plain=max(plain,?3) WHERE lease=?4`
          )
          .bind(now + delay, Number(refused), Number(plain), lease)
      );
  }
  if (sent || quota) statements.push(db.prepare('DELETE FROM mail_queue WHERE lease=?').bind(lease));
  const recorded = db.batch(statements);
  // The email is on its way, so the person does not wait for our bookkeeping. If the record is lost, the lease ends and
  // the minute tick repeats the same key, which Resend never sends twice (0262).
  if (sent && ctx) {
    ctx.waitUntil(recorded.catch(() => console.error('Mail delivery will be recorded again')));
    return { status: 'sent' };
  }
  await recorded;
  if (quota) return later(quotaUntil, now);
  return sent ? { status: 'sent' } : { status: 'queued', waitSeconds: Math.ceil(delay / 1000) };
}

/** One short run after a queued answer. The minute tick also wakes abandoned leases. */
export async function drainMail(env: Env) {
  if (env.OTP_DELIVERY !== 'email') return;
  const db = env.DB;
  const start = Date.now();
  const owner = randomId();
  const claimed = await db
    .prepare(
      `UPDATE mail_state SET consumer=?1,lease_until=?2
   WHERE id=1 AND lease_until<=?3 AND EXISTS (SELECT 1 FROM mail_queue LIMIT 1) RETURNING id`
    )
    .bind(owner, start + LEASE, start)
    .first();
  if (!claimed) return;
  let slow = false,
    quota = false,
    expired = 0;
  try {
    for (let step = 0; step < 5 && Date.now() - start < 14_000; step++) {
      const now = Date.now();
      const stale = await db
        .prepare(
          `DELETE FROM mail_queue WHERE id IN
       (SELECT id FROM mail_queue WHERE created_at<=? LIMIT 100) RETURNING id`
        )
        .bind(now - HOUR_MS)
        .all();
      expired += stale.results.length;
      if (stale.results.length)
        await db
          .prepare(
            `INSERT INTO security_days(day,event,count) VALUES (?,'email.expired',?)
        ON CONFLICT(day,event) DO UPDATE SET count=count+excluded.count`
          )
          .bind(utcDay(now), stale.results.length)
          .run();
      const info = await state(env).first<State>();
      if (info?.oldest && now - info.oldest > 60_000) slow = true;
      if (!info?.due || info.quota_until > now || info.due - now > 5000) return;
      if (info.due > now) await pause(info.due - now);
      const lease = randomId(),
        at = Date.now();
      const [, , rows] = await db.batch<Job>([
        db
          .prepare(
            // Mail nobody wants goes, unless it went out with mail somebody still wants: that goes again whole
            `DELETE FROM mail_queue WHERE id IN (SELECT id FROM mail_queue m WHERE due_at<=? AND address_mac IS NOT NULL
         AND NOT ${codeMail.wanted('m')} AND NOT EXISTS (SELECT 1 FROM mail_queue o WHERE o.lease=m.lease
         AND o.id!=m.id AND (o.address_mac IS NULL OR ${codeMail.wanted('o')})) LIMIT 100)`
          )
          .bind(at),
        permit(env, lease, at, false),
        // The first mail due decides: new mail goes in a batch of up to 100, and mail that went out before goes
        // again exactly as it went, so its key and payload stay the same (R273).
        db
          .prepare(
            `WITH ready AS (SELECT id,lease,due_at,created_at FROM mail_queue
           WHERE due_at<=?3 AND created_at>?4 AND (address_mac IS NULL OR lease IS NOT NULL OR ${codeMail.wanted()})),
         first AS (SELECT lease FROM ready ORDER BY due_at,created_at LIMIT 1)
         UPDATE mail_queue SET lease=?1,due_at=?2 WHERE id IN (
         SELECT id FROM ready WHERE lease IS (SELECT lease FROM first)
         ORDER BY due_at,created_at LIMIT CASE WHEN (SELECT lease FROM first) IS NULL AND EXISTS (
         SELECT 1 FROM mail_queue WHERE due_at<=?3 AND plain=1) THEN 1 ELSE ?5 END)
         AND EXISTS (SELECT 1 FROM mail_permits WHERE holder=?1)
         AND EXISTS (SELECT 1 FROM mail_state WHERE consumer=?6)
         RETURNING *`
          )
          .bind(lease, at + LEASE, at, at - HOUR_MS, BATCH, owner)
      ]);
      if (rows!.results.length) {
        const result = await dispatch(
          env,
          lease,
          rows!.results.sort((a, b) => a.id.localeCompare(b.id)),
          at
        );
        if (result.status === 'later') quota = true;
      } else await pause(IDLE_LOOK_AGAIN_MS);
    }
  } finally {
    await db.prepare('UPDATE mail_state SET consumer=NULL,lease_until=0 WHERE consumer=?').bind(owner).run();
    // Delivery has released its lease. No code waits behind an alert.
    if (slow || quota || expired) {
      const load = slow ? await mailLoad(env) : null;
      await signal(
        env,
        {
          ...(quota ? { quota: 1 } : {}),
          ...(expired ? { expired } : {}),
          ...(load?.mode === 'automatic' && load.active ? { load: 1 } : {}),
          ...(load && load.waitSeconds > 300 ? { delay: load.waitSeconds } : {})
        },
        Date.now()
      ).catch(() => undefined);
    }
  }
}

/** One indexed read for sign-in and the off-path load refresh. No queue details leave this module. */
export async function mailLoad(env: Env, now = Date.now()) {
  // An administrator relays codes directly. Automatic has no mail delivery time to measure.
  if (env.OTP_DELIVERY !== 'email') {
    const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key='highLoad'").first<{ value: string }>();
    const mode = row?.value === 'on' || row?.value === 'off' ? row.value : 'automatic';
    return { mode, active: mode === 'on', waitSeconds: 0 } as const;
  }
  const row = await env.DB.prepare(
    `SELECT slow_at,busy_at,last_wait,last_delivery,
   (SELECT value FROM app_settings WHERE key='highLoad') AS choice,
   (SELECT min(created_at) FROM mail_queue WHERE new_address=1) AS first_new,
   (SELECT min(created_at) FROM mail_queue) AS oldest
   FROM mail_state WHERE id=1`
  ).first<{
    slow_at: number;
    busy_at: number;
    last_wait: number;
    last_delivery: number;
    choice: string | null;
    first_new: number | null;
    oldest: number | null;
  }>();
  const mode = row?.choice === 'on' || row?.choice === 'off' ? row.choice : 'automatic';
  const age = now - (row?.oldest ?? now);
  const waiting = now - (row?.first_new ?? now) > 60_000;
  const cooling =
    !!row?.slow_at && (now - row.busy_at < 900_000 || (age >= 15_000 && now - age - row.busy_at < 900_000));
  const active = mode === 'on' || (mode === 'automatic' && (waiting || cooling));
  return {
    mode,
    active,
    waitSeconds: Math.ceil(Math.max(age, row && now - row.last_delivery < 60_000 ? row.last_wait : 0) / 1000)
  } as const;
}
