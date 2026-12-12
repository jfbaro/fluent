/** Administrator API: allowlist, submissions, publications, usage statistics and support payments. Every handler requires the admin role. */
import type { SubmissionView, UserView } from '@fluent/shared/api';
import type { Env, User } from './env.ts';
import { normalizeEmail, requireAdmin } from './auth.ts';
import { randomId } from './crypto.ts';
import { HttpError, json, readJson, str } from './http.ts';
import { listPublications, republish } from './publication.ts';
import { supportReport } from './support.ts';
import { usageExport, usageReport } from './usage.ts';

async function audit(env: Env, actor: User, action: string, detail: unknown): Promise<void> {
  await env.DB.prepare(`INSERT INTO audit_events (at, actor, action, detail) VALUES (?, ?, ?, ?)`)
    .bind(Date.now(), actor.email, action, JSON.stringify(detail))
    .run();
}

export async function handleAdmin(request: Request, env: Env, path: string): Promise<Response> {
  const admin = await requireAdmin(request, env);
  const method = request.method;
  const parts = path.split('/').filter(Boolean); // ['api','v1','admin',...]
  const [section, id, action] = [parts[3], parts[4], parts[5]];

  if (section === 'overview' && method === 'GET') {
    const [users, pending, pub] = await Promise.all([
      env.DB.prepare(`SELECT status, COUNT(*) AS n FROM users GROUP BY status`).all<{ status: string; n: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS n FROM submissions WHERE status = 'with_editor'`).first<{ n: number }>(),
      env.DB.prepare(`SELECT generation, release_id, published_at FROM publications ORDER BY generation DESC LIMIT 1`).first()
    ]);
    return json({
      users: Object.fromEntries(users.results.map((r) => [r.status, r.n])),
      submissionsWithEditor: pending?.n ?? 0,
      publication: pub ?? null,
      otpDelivery: env.OTP_DELIVERY
    });
  }

  if (section === 'users') {
    if (method === 'GET' && !id) {
      const { results } = await env.DB.prepare(
        `SELECT id, email, role, status, created_at AS createdAt, last_seen_at AS lastSeenAt FROM users ORDER BY status, email`
      ).all<UserView>();
      return json({ users: results });
    }
    if (method === 'POST' && !id) {
      const body = await readJson(request);
      const email = normalizeEmail(body.email);
      const role = body.role === 'admin' ? 'admin' : 'learner';
      if (!email) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
      const now = Date.now();
      const existing = await env.DB.prepare(`SELECT id, status FROM users WHERE email = ?`).bind(email).first<{ id: string; status: string }>();
      if (existing && existing.status !== 'revoked') throw new HttpError(409, 'ALREADY_INVITED', 'This address is already on the list.');
      if (existing) {
        await env.DB.prepare(`UPDATE users SET status = 'invited', role = ?, updated_at = ? WHERE id = ?`).bind(role, now, existing.id).run();
      } else {
        await env.DB.prepare(`INSERT INTO users (id, email, role, status, invited_by, created_at, updated_at) VALUES (?, ?, ?, 'invited', ?, ?, ?)`)
          .bind(randomId(), email, role, admin.id, now, now)
          .run();
      }
      await audit(env, admin, 'user.invite', { email, role });
      return json({ invited: email }, 201);
    }
    if (method === 'PATCH' && id) {
      const body = await readJson(request);
      if (id === admin.id && (body.status === 'revoked' || body.role === 'learner')) {
        throw new HttpError(409, 'SELF_LOCKOUT', 'You cannot remove your own administrator access.');
      }
      const now = Date.now();
      if (body.role === 'admin' || body.role === 'learner') {
        await env.DB.prepare(`UPDATE users SET role = ?, updated_at = ? WHERE id = ?`).bind(body.role, now, id).run();
      }
      if (body.status === 'revoked') {
        await env.DB.batch([
          env.DB.prepare(`UPDATE users SET status = 'revoked', updated_at = ? WHERE id = ?`).bind(now, id),
          env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`).bind(now, id)
        ]);
      } else if (body.status === 'invited') {
        await env.DB.prepare(`UPDATE users SET status = 'invited', updated_at = ? WHERE id = ? AND status = 'revoked'`).bind(now, id).run();
      }
      await audit(env, admin, 'user.update', { id, role: body.role, status: body.status });
      return json({ updated: id });
    }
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
    if (method === 'GET' && !id) {
      const status = new URL(request.url).searchParams.get('status') ?? 'with_editor';
      const { results } = await env.DB.prepare(
        `SELECT s.id, s.client_id AS clientId, s.term, s.meaning, s.explanation_language AS explanationLanguage, s.status,
                s.created_at AS createdAt, s.resolved_at AS resolvedAt, s.resolution_note AS resolutionNote, u.email
           FROM submissions s JOIN users u ON u.id = s.user_id
          WHERE (?1 = 'all' OR s.status = ?1) ORDER BY s.created_at DESC LIMIT 200`
      )
        .bind(status)
        .all<SubmissionView>();
      return json({ submissions: results });
    }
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
      const generation = await republish(env, Number(id), admin.email);
      return json({ generation }, 201);
    }
  }

  if (section === 'support' && method === 'GET' && !id) return supportReport(env);

  if (section === 'usage' && method === 'GET') {
    const url = new URL(request.url);
    if (!id) return usageReport(env, url);
    if (id === 'export') return usageExport(env, url);
  }

  if (section === 'audit' && method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT at, actor, action, detail FROM audit_events ORDER BY id DESC LIMIT 100`).all();
    return json({ events: results });
  }

  throw new HttpError(404, 'NOT_FOUND');
}
