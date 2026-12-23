/** Administrator API: people and sign-up, sign-in protection, submissions, publications and Publish to production, usage statistics, health on phones and support payments. Every handler requires the admin role. */
import { handleAlerts } from '../operations/alerts.ts';
import { currentLoad } from '../operations/high-load.ts';
import { adminCounts } from '../usage/admin-analytics.ts';
import { sendToStore } from '../learner-store/store-client.ts';
import { startAsNew } from '../progress/start-as-new.ts';
import { isTestSite } from '@fluent/shared/test-site';
import { handleInvitations, memberHistory } from '../sign-in/invitations.ts';
import { validRules } from '@fluent/shared/invitations';
import { currentSettings, settingsChanged } from '../operations/settings.ts';
import { googleEnabled } from '../sign-in/google.ts';
import { healthReport } from '../usage/health.ts';
import { faultExamples, sourceMap } from '../usage/fault-reports.ts';
import { reportPicture, reportsPage } from '../usage/issue-reports.ts';
import { personActivity } from '../usage/person-activity.ts';
import { cleanUpNow } from '../operations/cleanup.ts';
import { SECURITY_EVENTS, type SecurityEvent, type SecurityReport, type UsersPage } from '@fluent/shared/api';
import type { Env, User } from '../env.ts';
import { accountByEmail, normalizeEmail, requireAdmin } from '../sign-in/auth.ts';
import { recordEvent } from '../operations/audit.ts';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { handlePasskeys } from '../sign-in/passkeys.ts';
import { signUpSettings } from '../sign-in/protection.ts';
import { randomId } from '../crypto.ts';
import { HttpError, json, readJson, str } from '../http.ts';
import { promotionView, startPromotion } from '../release/promotion.ts';
import { listPublications, republish } from '../release/publication.ts';
import type { PageContext } from '../release/learner-page.ts';
import { supportReport } from '../support.ts';
import { listAudit, listPeople, listSubmissions } from './admin-lists.ts';
import { usageExport, usageLearners, usageReport } from '../usage/usage.ts';

const audit = (env: Env, actor: User, action: string, detail: unknown) => recordEvent(env, actor.email, action, detail);

export async function handleAdmin(request: Request, env: Env, path: string, ctx?: PageContext): Promise<Response> {
  const admin = await requireAdmin(request, env);
  const method = request.method;
  const parts = path.split('/').filter(Boolean); // ['api','v1','admin',...]
  const [section, id, action] = [parts[3], parts[4], parts[5]];

  if (section === 'invitations') return handleInvitations(request, env, admin, true, id);
  if (section === 'users' && id && action === 'invitations' && method === 'GET') return memberHistory(env, id);
  if (section === 'users' && id && action === 'activity' && method === 'GET') return personActivity(env, id);
  if (section === 'overview' && method === 'GET') {
    const [counts, pub] = await Promise.all([
      adminCounts(env, 'overview'),
      env.DB.prepare(
        `SELECT generation, release_id, published_at FROM publications ORDER BY generation DESC LIMIT 1`
      ).first()
    ]);
    const { pending = 0, ...users } = JSON.parse(counts.rows[0]!.counts);
    return json(
      {
        users,
        submissionsWithEditor: pending,
        publication: pub ?? null,
        otpDelivery: env.OTP_DELIVERY
      },
      200,
      { 'X-Fluent-Analytics': counts.source }
    );
  }

  if (section === 'users') {
    if (method === 'GET' && !id) {
      const url = new URL(request.url);
      const page: UsersPage = await listPeople(env, url.searchParams);
      return json(isTestSite(url.hostname) ? { ...page, startsAsNew: true } : page);
    }
    if (method === 'POST' && !id) {
      const body = await readJson(request);
      const email = normalizeEmail(body.email);
      const role = body.role === 'admin' ? 'admin' : 'learner';
      if (!email) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
      const now = Date.now();
      const existing = await accountByEmail(env, email);
      if (existing)
        throw new HttpError(
          409,
          'ALREADY_LISTED',
          existing.status === 'blocked'
            ? 'This address is blocked. Unblock it instead.'
            : 'This address already has an account.'
        );
      await env.DB.prepare(
        `INSERT INTO users (id, email, role, status, invited_by, created_at, updated_at) VALUES (?, ?, ?, 'invited', ?, ?, ?)`
      )
        .bind(randomId(), email, role, admin.id, now, now)
        .run();
      await audit(env, admin, 'user.invite', { email, role });
      return json({ invited: email }, 201);
    }
    // Staging and local only: the account's saved progress goes now, and each of its phones starts as new (0402)
    if (method === 'POST' && id && action === 'start-as-new') {
      const email = await startAsNew(env, new URL(request.url).hostname, id);
      await audit(env, admin, 'user.startAsNew', { id, email });
      return json({ started: id });
    }
    if (method === 'PATCH' && id) {
      const body = await readJson(request);
      if (id === admin.id && (body.status === 'blocked' || body.role === 'learner')) {
        throw new HttpError(409, 'SELF_LOCKOUT', 'You cannot remove your own administrator access.');
      }
      const now = Date.now();
      if (body.role === 'admin')
        await env.DB.prepare(`UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?`).bind(now, id).run();
      else if (body.role === 'learner') {
        const result = await sendToStore(env, id, 'demote', undefined, now);
        if (!result.ok) throw new HttpError(503, 'SESSION_UNAVAILABLE');
      }
      if (body.status === 'blocked') {
        const result = await sendToStore(env, id, 'block', undefined, now);
        if (!result.ok) throw new HttpError(503, 'SESSION_UNAVAILABLE');
      } else if (body.status === 'active') {
        // Unblocking: the person signs in again with a new code.
        await env.DB.prepare(`UPDATE users SET status = 'active', updated_at = ? WHERE id = ? AND status = 'blocked'`)
          .bind(now, id)
          .run();
      }
      await audit(env, admin, 'user.update', { id, role: body.role, status: body.status });
      return json({ updated: id });
    }
  }

  if (section === 'security' && method === 'GET') {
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
    const report: SecurityReport = {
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
    return json(report);
  }

  if (section === 'settings' && method === 'PATCH') {
    const body = await readJson(request);
    const now = Date.now();
    const writes: D1PreparedStatement[] = [];
    if (body.invitationRules !== undefined) {
      if (!validRules(body.invitationRules)) throw new HttpError(400, 'INVALID_SETTING');
      writes.push(
        env.DB.prepare("UPDATE app_settings SET value=?,updated_at=?,updated_by=? WHERE key='invitationRules'").bind(
          JSON.stringify(body.invitationRules),
          now,
          admin.email
        )
      );
    }
    if (body.signUp !== undefined) {
      if (body.signUp !== 'open' && body.signUp !== 'invitations' && body.signUp !== 'paused')
        throw new HttpError(400, 'INVALID_SETTING', 'Sign-up is open or paused.');
      writes.push(
        env.DB.prepare(
          `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('signUp', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
        ).bind(body.signUp, now, admin.email)
      );
    }
    if (body.diagnostics !== undefined) {
      if (body.diagnostics !== 'on' && body.diagnostics !== 'off')
        throw new HttpError(400, 'INVALID_SETTING', 'Fault details are on or off.');
      // Each site keeps its own (tools/release/parity.mjs): switching details off in a hurry blocks no deploy
      writes.push(
        env.DB.prepare(
          `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('diagnostics', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
        ).bind(body.diagnostics, now, admin.email)
      );
    }
    if (body.highLoad !== undefined) {
      if (!['on', 'off', 'automatic'].includes(String(body.highLoad)) || typeof body.highLoad !== 'string')
        throw new HttpError(400, 'INVALID_SETTING');
      writes.push(
        env.DB.prepare(
          `INSERT INTO app_settings(key,value,updated_at,updated_by) VALUES('highLoad',?,?,?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`
        ).bind(body.highLoad, now, admin.email)
      );
    }
    if (body.signUpPace !== undefined) {
      if (
        typeof body.signUpPace !== 'number' ||
        !Number.isInteger(body.signUpPace) ||
        body.signUpPace < 0 ||
        body.signUpPace > 100000
      )
        throw new HttpError(400, 'INVALID_SETTING');
      writes.push(
        env.DB.prepare(
          `INSERT INTO app_settings(key,value,updated_at,updated_by) VALUES('signUpPace',?,?,?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`
        ).bind(String(body.signUpPace), now, admin.email)
      );
    }
    if (body.dailyCap !== undefined) {
      if (!Number.isInteger(body.dailyCap) || (body.dailyCap as number) < 0 || (body.dailyCap as number) > 100_000)
        throw new HttpError(400, 'INVALID_SETTING', 'The daily cap is a whole number from 0 to 100,000.');
      writes.push(
        env.DB.prepare(
          `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('signUpDailyCap', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
        ).bind(String(body.dailyCap), now, admin.email)
      );
    }
    if (writes.length === 0) throw new HttpError(400, 'INVALID_SETTING', 'Nothing to change.');
    await env.DB.batch(writes);
    settingsChanged(env);
    if (body.highLoad !== undefined) await currentLoad(env);
    await audit(env, admin, 'settings.update', {
      highLoad: body.highLoad,
      invitationRules: body.invitationRules,
      signUp: body.signUp,
      dailyCap: body.dailyCap,
      signUpPace: body.signUpPace,
      diagnostics: body.diagnostics
    });
    return json({ updated: true });
  }

  if (section === 'sign-in-codes' && method === 'GET') {
    if (env.OTP_DELIVERY !== 'admin-relay') return json({ mode: env.OTP_DELIVERY, codes: [] });
    const { results } = await env.DB.prepare(
      `SELECT u.email, c.relay_code AS code, c.expires_at AS expiresAt FROM otp_challenges c JOIN users u ON u.id = c.user_id
        WHERE c.consumed_at IS NULL AND c.relay_code IS NOT NULL AND c.expires_at > ? ORDER BY c.created_at DESC`
    )
      .bind(Date.now())
      .all();
    return json({ mode: env.OTP_DELIVERY, codes: results });
  }

  if (section === 'submissions') {
    if (method === 'GET' && !id) return json(await listSubmissions(env, new URL(request.url).searchParams));
    if (method === 'POST' && id && action === 'resolve') {
      const body = await readJson(request);
      const status = body.status === 'accepted' || body.status === 'rejected' ? body.status : null;
      if (!status) throw new HttpError(400, 'INVALID_STATUS');
      const res = await env.DB.prepare(
        `UPDATE submissions SET status = ?, resolution_note = ?, resolved_at = ?, resolved_by = ? WHERE id = ? AND status = 'with_editor'`
      )
        .bind(status, str(body.note, 500), Date.now(), admin.id, id)
        .run();
      if (!res.meta.changes) throw new HttpError(409, 'ALREADY_RESOLVED');
      await audit(env, admin, 'submission.resolve', { id, status });
      return json({ resolved: id, status });
    }
  }

  if (section === 'publications') {
    if (method === 'GET' && !id) return json({ publications: await listPublications(env) });
    if (method === 'POST' && id && action === 'republish') {
      const generation = await republish(env, Number(id), admin.email, ctx);
      return json({ generation }, 201);
    }
  }

  // Publish to production, on staging only (decision 0081)
  if (section === 'promotion' && !id) {
    if (method === 'GET') return json(await promotionView(env));
    if (method === 'POST') return startPromotion(request, env, admin);
  }

  if (section === 'support' && method === 'GET' && !id) return supportReport(env);

  // The administrator's own keys to this app (decision 0535)
  if (section === 'passkeys' && !action)
    return handlePasskeys(request, env, new URL(request.url), admin, 'admin', id ? `/${id}` : '', ctx);

  if (section === 'alerts' && !id) return handleAlerts(request, env, admin);
  if (section === 'health' && method === 'GET' && !id) return healthReport(env, new URL(request.url), admin);
  if (section === 'fault-reports' && method === 'GET' && !id) return faultExamples(env, new URL(request.url));
  if (section === 'issue-reports' && method === 'GET' && !id)
    return json(await reportsPage(env, new URL(request.url).searchParams.get('before')));
  if (section === 'issue-reports' && method === 'GET' && id && action === 'picture') return reportPicture(env, id);
  if (section === 'source-maps' && method === 'GET' && id && !action) return sourceMap(env, id);
  if (section === 'cleanup' && method === 'POST' && !id) {
    const run = await cleanUpNow(env);
    await audit(env, admin, 'cleanup.run', { slices: run.slices, finished: run.finished });
    return json(run);
  }

  if (section === 'usage' && method === 'GET') {
    const url = new URL(request.url);
    if (!id) return usageReport(env, url);
    if (id === 'learners') return usageLearners(env, url);
    if (id === 'export') return usageExport(env, url);
  }

  if (section === 'audit' && method === 'GET') {
    return json(await listAudit(env, new URL(request.url).searchParams));
  }

  throw new HttpError(404, 'NOT_FOUND');
}
