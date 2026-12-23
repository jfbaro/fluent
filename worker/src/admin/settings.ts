/** Overview's sign-in protection (what the last 14 days saw) and the settings an administrator changes there and in Health */
import { validRules } from '@fluent/shared/invitations';
import { SECURITY_EVENTS, type SecurityEvent, type SecurityReport } from '@fluent/shared/api';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import type { Env, User } from '../env.ts';
import { HttpError, json, readJson } from '../http.ts';
import { recordEvent } from '../operations/audit.ts';
import { currentLoad } from '../operations/high-load.ts';
import { currentSettings, settingsChanged } from '../operations/settings.ts';
import { googleEnabled } from '../sign-in/google.ts';
import { signUpSettings } from '../sign-in/protection.ts';

export async function securityReport(env: Env): Promise<SecurityReport> {
  const settings = await signUpSettings(env);
  const today = utcDay();
  const [rows, cap, changed] = await Promise.all([
    env.DB.prepare(`SELECT day, event, count FROM security_days WHERE day >= ? ORDER BY day DESC`)
      .bind(utcDay(Date.now() - 13 * DAY_MS))
      .all<{ day: string; event: string; count: number }>(),
    env.DB.prepare(`SELECT count FROM rate_limits WHERE bucket = ?`)
      .bind(`code-new-day:${today}`)
      .first<{ count: number }>(),
    // The migration seeds the row at time 0; only a change made in the console has a time and a person.
    env.DB.prepare(`SELECT updated_at, updated_by FROM app_settings WHERE key = 'signUp' AND updated_at > 0`).first<{
      updated_at: number;
      updated_by: string | null;
    }>()
  ]);
  const byDay = new Map<string, Partial<Record<SecurityEvent, number>>>();
  for (const r of rows.results) {
    if (!(SECURITY_EVENTS as readonly string[]).includes(r.event)) continue;
    const events = byDay.get(r.day) ?? {};
    events[r.event as SecurityEvent] = r.count;
    byDay.set(r.day, events);
  }
  return {
    highLoad: await currentLoad(env),
    invitationRules: (await currentSettings(env)).invitationRules,
    waitingInvitations:
      (await env.DB.prepare(
        'SELECT count(*) AS n FROM invitations WHERE expires_at>? AND seats_taken<seats AND cancelled_at IS NULL'
      )
        .bind(Date.now())
        .first<number>('n')) ?? 0,
    signUp: settings.chosen,
    signUpInForce: settings.mode,
    signUpChangedAt: changed?.updated_at ?? null,
    signUpChangedBy: changed?.updated_by ?? null,
    dailyCap: settings.dailyCap,
    signUpPace: settings.signUpPace ?? 0,
    newAddressCodesToday: Math.min(cap?.count ?? 0, settings.dailyCap),
    humanCheck: !!(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY),
    google: googleEnabled(env),
    delivery: env.OTP_DELIVERY,
    days: [...byDay].map(([day, events]) => ({ day, events }))
  };
}

const oneOf =
  (...choices: string[]) =>
  (asked: unknown) =>
    typeof asked === 'string' && choices.includes(asked) ? asked : null;
const upTo100000 = (asked: unknown) =>
  Number.isInteger(asked) && (asked as number) >= 0 && (asked as number) <= 100_000 ? String(asked) : null;

interface Setting {
  /** Its row in app_settings */
  key: string;
  /** What that row keeps for the value asked for, or null when it may not be that */
  value: (asked: unknown) => string | null;
  refusal?: string;
}

/** Every setting changed here, by its name in the request */
const SETTINGS: Record<string, Setting> = {
  highLoad: { key: 'highLoad', value: oneOf('on', 'off', 'automatic') },
  invitationRules: {
    key: 'invitationRules',
    value: (asked) => (validRules(asked) ? JSON.stringify(asked) : null)
  },
  signUp: {
    key: 'signUp',
    value: oneOf('open', 'invitations', 'paused'),
    refusal: 'Sign-up is open, by invitation or paused.'
  },
  dailyCap: {
    key: 'signUpDailyCap',
    value: upTo100000,
    refusal: 'The daily cap is a whole number from 0 to 100,000.'
  },
  signUpPace: { key: 'signUpPace', value: upTo100000 },
  // Each site keeps its own (tools/release/parity.mjs): switching details off in a hurry blocks no deploy
  diagnostics: { key: 'diagnostics', value: oneOf('on', 'off'), refusal: 'Fault details are on or off.' }
};

/** Changes the settings the request names: all of them, or none when one may not have its value */
export async function changeSettings(request: Request, env: Env, admin: User): Promise<Response> {
  const body = await readJson(request);
  const now = Date.now();
  const asked = Object.keys(SETTINGS).filter((name) => body[name] !== undefined);
  const writes = asked.map((name) => {
    const { key, value, refusal } = SETTINGS[name]!;
    const kept = value(body[name]);
    if (kept === null) throw new HttpError(400, 'INVALID_SETTING', refusal);
    return env.DB.prepare(
      `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
    ).bind(key, kept, now, admin.email);
  });
  if (!writes.length) throw new HttpError(400, 'INVALID_SETTING', 'Nothing to change.');
  await env.DB.batch(writes);
  settingsChanged(env);
  if (body.highLoad !== undefined) await currentLoad(env);
  await recordEvent(env, admin.email, 'settings.update', Object.fromEntries(asked.map((name) => [name, body[name]])));
  return json({ updated: true });
}
