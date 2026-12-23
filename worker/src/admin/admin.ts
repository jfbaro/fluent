/** The administrator API: which request goes where. Every one needs the admin role, and what it does lives beside its subject. */
import type { Env, User } from '../env.ts';
import { HttpError, json, readJson, str } from '../http.ts';
import { handleAlerts } from '../operations/alerts.ts';
import { recordEvent } from '../operations/audit.ts';
import { cleanUpNow } from '../operations/cleanup.ts';
import type { PageContext } from '../release/learner-page.ts';
import { promotionView, startPromotion } from '../release/promotion.ts';
import { listPublications, republish } from '../release/publication.ts';
import { requireAdmin } from '../sign-in/auth.ts';
import { handleInvitations, memberHistory } from '../sign-in/invitations.ts';
import { handlePasskeys } from '../sign-in/passkeys.ts';
import { supportReport } from '../support.ts';
import { adminCounts } from '../usage/admin-analytics.ts';
import { faultExamples, sourceMap } from '../usage/fault-reports.ts';
import { healthReport } from '../usage/health.ts';
import { reportPicture, reportsPage } from '../usage/issue-reports.ts';
import { personActivity } from '../usage/person-activity.ts';
import { usageExport, usageLearners, usageReport } from '../usage/usage.ts';
import { listAudit, listSubmissions } from './admin-lists.ts';
import { invitePerson, people, startPersonAsNew, updatePerson } from './people.ts';
import { changeSettings, securityReport } from './settings.ts';

export async function handleAdmin(request: Request, env: Env, path: string, ctx?: PageContext): Promise<Response> {
  const admin = await requireAdmin(request, env);
  const method = request.method;
  const url = new URL(request.url);
  const parts = path.split('/').filter(Boolean); // ['api','v1','admin',...]
  const [section, id, action] = [parts[3], parts[4], parts[5]];

  if (section === 'overview' && method === 'GET') return overview(env);
  if (section === 'security' && method === 'GET') return json(await securityReport(env));
  if (section === 'settings' && method === 'PATCH') return changeSettings(request, env, admin);
  if (section === 'support' && method === 'GET' && !id) return supportReport(env);

  if (section === 'invitations') return handleInvitations(request, env, admin, true, id);
  if (section === 'sign-in-codes' && method === 'GET') return codesToPassOn(env);
  if (section === 'users' && method === 'GET' && !id) return people(request, env);
  if (section === 'users' && method === 'GET' && id && action === 'invitations') return memberHistory(env, id);
  if (section === 'users' && method === 'GET' && id && action === 'activity') return personActivity(env, id);
  if (section === 'users' && method === 'POST' && !id) return invitePerson(request, env, admin);
  if (section === 'users' && method === 'POST' && id && action === 'start-as-new')
    return startPersonAsNew(request, env, admin, id);
  if (section === 'users' && method === 'PATCH' && id) return updatePerson(request, env, admin, id);

  if (section === 'submissions' && method === 'GET' && !id) return json(await listSubmissions(env, url.searchParams));
  if (section === 'submissions' && method === 'POST' && id && action === 'resolve')
    return resolveSubmission(request, env, admin, id);

  if (section === 'publications' && method === 'GET' && !id) return json({ publications: await listPublications(env) });
  if (section === 'publications' && method === 'POST' && id && action === 'republish')
    return json({ generation: await republish(env, Number(id), admin.email, ctx) }, 201);
  // Publish to production, on staging only (decision 0081)
  if (section === 'promotion' && method === 'GET' && !id) return json(await promotionView(env));
  if (section === 'promotion' && method === 'POST' && !id) return startPromotion(request, env, admin);

  // The administrator's own keys to this app (decision 0535)
  if (section === 'passkeys' && !action)
    return handlePasskeys(request, env, url, admin, 'admin', id ? `/${id}` : '', ctx);
  if (section === 'alerts' && !id) return handleAlerts(request, env, admin);

  if (section === 'health' && method === 'GET' && !id) return healthReport(env, url, admin);
  if (section === 'fault-reports' && method === 'GET' && !id) return faultExamples(env, url);
  if (section === 'issue-reports' && method === 'GET' && !id)
    return json(await reportsPage(env, url.searchParams.get('before')));
  if (section === 'issue-reports' && method === 'GET' && id && action === 'picture') return reportPicture(env, id);
  if (section === 'source-maps' && method === 'GET' && id && !action) return sourceMap(env, id);
  if (section === 'cleanup' && method === 'POST' && !id) {
    const run = await cleanUpNow(env);
    await recordEvent(env, admin.email, 'cleanup.run', { slices: run.slices, finished: run.finished });
    return json(run);
  }

  if (section === 'usage' && method === 'GET' && !id) return usageReport(env, url);
  if (section === 'usage' && method === 'GET' && id === 'learners') return usageLearners(env, url);
  if (section === 'usage' && method === 'GET' && id === 'export') return usageExport(env, url);
  if (section === 'audit' && method === 'GET') return json(await listAudit(env, url.searchParams));

  throw new HttpError(404, 'NOT_FOUND');
}

async function overview(env: Env): Promise<Response> {
  const [counts, pub] = await Promise.all([
    adminCounts(env, 'overview'),
    env.DB.prepare(
      `SELECT generation, release_id, published_at FROM publications ORDER BY generation DESC LIMIT 1`
    ).first()
  ]);
  const { pending = 0, ...users } = JSON.parse(counts.rows[0]!.counts);
  return json({ users, submissionsWithEditor: pending, publication: pub ?? null, otpDelivery: env.OTP_DELIVERY }, 200, {
    'X-Fluent-Analytics': counts.source
  });
}

/** The sign-in codes an administrator passes on by hand while no email goes out (decision 0008) */
async function codesToPassOn(env: Env): Promise<Response> {
  if (env.OTP_DELIVERY !== 'admin-relay') return json({ mode: env.OTP_DELIVERY, codes: [] });
  const { results } = await env.DB.prepare(
    `SELECT u.email, c.relay_code AS code, c.expires_at AS expiresAt FROM otp_challenges c JOIN users u ON u.id = c.user_id
      WHERE c.consumed_at IS NULL AND c.relay_code IS NOT NULL AND c.expires_at > ? ORDER BY c.created_at DESC`
  )
    .bind(Date.now())
    .all();
  return json({ mode: env.OTP_DELIVERY, codes: results });
}

/** Accepts or rejects an expression a learner shared, once */
async function resolveSubmission(request: Request, env: Env, admin: User, id: string): Promise<Response> {
  const body = await readJson(request);
  const status = body.status === 'accepted' || body.status === 'rejected' ? body.status : null;
  if (!status) throw new HttpError(400, 'INVALID_STATUS');
  const res = await env.DB.prepare(
    `UPDATE submissions SET status = ?, resolution_note = ?, resolved_at = ?, resolved_by = ? WHERE id = ? AND status = 'with_editor'`
  )
    .bind(status, str(body.note, 500), Date.now(), admin.id, id)
    .run();
  if (!res.meta.changes) throw new HttpError(409, 'ALREADY_RESOLVED');
  await recordEvent(env, admin.email, 'submission.resolve', { id, status });
  return json({ resolved: id, status });
}
