/**
 * Owner alerts (decisions 0155 and 0242): the incident list Admin shows, the owner's phone registering for Web
 * Push, and sending an alert by Web Push and Telegram.
 */
import {
  alertText,
  alertLanguage,
  type Incident,
  type AlertReport,
  type AlertKind,
  type AlertLanguage
} from '@fluent/shared/alerts';
import { forAdmin, type Env, type User } from '../env.ts';
import { changeSetting, readSetting } from './alert-settings.ts';
import { HttpError, json, readJson } from '../http.ts';
import { pushTarget, vapidKeys } from '../reminders/push-target.ts';
import { sendPush, vapidSigner, type PushTarget } from '../reminders/web-push.ts';
import { HOUR_MS } from '@fluent/shared/time';

type Device = PushTarget & { language: AlertLanguage; owner: string };
type State = Partial<Record<AlertKind, Incident & { sent: number; announced: boolean }>>;

function owner(env: Env, admin: User) {
  return admin.role === 'admin' && forAdmin(admin) && admin.email === env.OWNER_EMAIL?.toLowerCase();
}

export async function alertReport(env: Env, admin: User): Promise<AlertReport> {
  const state = await readSetting<State>(env, 'alertState', {});
  return {
    incidents: Object.values(state)
      .sort((a, b) => b.at - a.at)
      .map(({ kind, count, at, active }) => ({ kind, count, at, active })),
    ...(owner(env, admin) ? { pushKey: vapidKeys(env)?.publicKey ?? null } : {})
  };
}

/** A phone may check only its own endpoint. No response contains a subscription. */
export async function handleAlerts(request: Request, env: Env, admin: User) {
  if (!owner(env, admin)) throw new HttpError(403, 'FORBIDDEN');
  const body = await readJson<Partial<Device>>(request, 4096);
  if (!body.endpoint || typeof body.endpoint !== 'string') throw new HttpError(400, 'INVALID_ENDPOINT');
  if (request.method === 'POST') {
    const devices = await readSetting<Device[]>(env, 'alertDevices', []);
    return json({ enabled: devices.some((d) => d.endpoint === body.endpoint && d.owner === admin.id) });
  }
  if (request.method !== 'PUT' && request.method !== 'DELETE') throw new HttpError(405, 'METHOD_NOT_ALLOWED');
  const target = request.method === 'PUT' ? pushTarget(body) : null;
  if (target && !vapidKeys(env)) throw new HttpError(404, 'PUSH_OFF');
  await changeSetting<Device[], void>(env, 'alertDevices', [], (devices) => {
    const keep = devices.filter((d) => d.endpoint !== body.endpoint && d.owner === admin.id);
    if (target) {
      if (keep.length >= 3) throw new HttpError(409, 'ALERT_DEVICES_FULL');
      keep.push({ ...target, language: alertLanguage(body.language), owner: admin.id });
    }
    devices.splice(0, devices.length, ...keep);
  });
  if (target) await signal(env, { push: 0 }, Date.now());
  return json({ enabled: !!target });
}

async function telegram(env: Env, text: string) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  const result = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(6500),
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, link_preview_options: { is_disabled: true } })
  });
  await result.body?.cancel();
  if (!result.ok) throw new Error('Telegram unavailable');
}

export async function notify(env: Env, alert: Incident) {
  const vapid = vapidKeys(env);
  const staging = env.ADMIN_DATASET === 'fluent_staging_admin';
  const prefix = staging ? 'Staging · Fluent' : 'Fluent';
  const link = env.PUBLIC_ORIGIN ? new URL('/admin/#health', env.PUBLIC_ORIGIN).href : '/admin/#health';
  const message = (lang: AlertLanguage) => {
    const t = alertText[lang];
    return [prefix, alert.active ? '' : t.recovery, t[alert.kind], String(alert.count)].filter(Boolean).join(' · ');
  };
  const send = async () => {
    if (!vapid || !env.OWNER_EMAIL || alert.kind === 'push') return;
    const devices = await readSetting<Device[]>(env, 'alertDevices', []);
    if (!devices.length) return;
    const user = await env.DB.prepare("SELECT id FROM users WHERE email=? AND role='admin' AND status='active'")
      .bind(env.OWNER_EMAIL.toLowerCase())
      .first<{ id: string }>();
    if (!user) return;
    const expired: Device[] = [];
    const authorize = vapidSigner(vapid, Date.now());
    await Promise.allSettled(
      devices
        .filter((d) => d.owner === user.id)
        .map(async (d) => {
          const status = await sendPush(d, { message: message(d.language), kind: alert.kind }, authorize, 3600);
          if (status === 410 || status === 404) expired.push(d);
        })
    );
    if (expired.length) {
      await changeSetting<Device[], void>(env, 'alertDevices', [], (list) => {
        for (const d of expired) {
          const i = list.findIndex((v) => v.endpoint === d.endpoint && v.auth === d.auth);
          if (i >= 0) list.splice(i, 1);
        }
      });
      await signal(env, { push: expired.length }, Date.now());
    }
  };
  await Promise.allSettled([send(), telegram(env, `${message('en')}\n${link}`)]);
}

/** Leave missing readings alone. Zero clears a known problem exactly once. */
export async function signal(env: Env, readings: Partial<Record<AlertKind, number>>, now: number) {
  const notices = await changeSetting<State, Incident[]>(env, 'alertState', {}, (state) => {
    const outgoing: Incident[] = [];
    for (const kind of Object.keys(readings) as AlertKind[]) {
      const count = readings[kind]!;
      const previous = state[kind];
      if (!Number.isFinite(count) || count < 0 || now < (previous?.at ?? 0)) continue;
      const active = count > 0;
      if (!active && !previous?.active) continue;
      const repeat = active && (!previous || now - previous.sent >= HOUR_MS);
      if (active && !repeat && previous?.active && previous.count === count) continue;
      const announce = active ? repeat : !!previous?.announced;
      const incident = { kind, count, at: now, active };
      if (announce) outgoing.push(incident);
      state[kind] = {
        ...incident,
        sent: repeat ? now : (previous?.sent ?? 0),
        announced: active && (repeat || !!previous?.announced)
      };
    }
    return outgoing;
  });
  // Telegram allows only a small burst to one chat. Both channels start together for each kind.
  for (const notice of notices) await notify(env, notice);
}
