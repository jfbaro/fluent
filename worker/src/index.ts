/**
 * Fluent Worker: the only server-side component.
 *
 *   /                  learner PWA entry (current publication HTML, kept at the edge: learner-page.ts)
 *   /sw.js             stable learner service worker (static asset, always revalidated)
 *   /assets|content|releases|audio/*   immutable R2 objects
 *   /admin/*           admin PWA (static assets, online only)
 *   /api/v1/*          JSON API (study progress sync: progress.ts)
 *
 * Two cron triggers send waiting mail and reminders each minute, and keep the data tidy every ten (maintenance.ts).
 */
import { countEvent } from './sign-in/protection.ts';
import { signal } from './operations/alerts.ts';
import { requirePublisher } from './release/publication.ts';
import { currentLoad, backgroundLoad } from './operations/high-load.ts';
import { attachRenewal } from './sign-in/sessions.ts';
export { LearnerStore } from './learner-store/learner-store.ts';
export { UsageTally } from './usage/usage-tally.ts';
import { resetCheckAccount } from './learner-store/store-client.ts';
import { handleInvitations } from './sign-in/invitations.ts';
import { inspectInvitation } from './sign-in/invitation-access.ts';
import type { Env } from './env.ts';
import {
  invitationSummary,
  requireUser,
  adminAccess,
  adminCodesAllowed,
  getUser,
  renewedSessionCookie,
  requestCode,
  signOut,
  verifyCode
} from './sign-in/auth.ts';
import { collectGoogle, devAccountPage, googleCallback, googleEnabled, startGoogle } from './sign-in/google.ts';
import { handlePasskeys, passkeyQuestion, passkeySignIn, passkeySite } from './sign-in/passkeys.ts';
import { edgeAllows, humanCheckEnabled, limitedNetwork, signUpOptions } from './sign-in/protection.ts';
import { handleAdmin } from './admin/admin.ts';
import { privacyPage } from './privacy.ts';
import {
  readJson,
  HttpError,
  fail,
  json,
  withSecurityHeaders,
  edgePolicy,
  REVALIDATE,
  IMMUTABLE,
  notFound,
  afterAnswer
} from './http.ts';
import type { MeResponse, SignInOptions } from '@fluent/shared/api';
import { isObjectPath, serveObject } from './release/objects.ts';
import { handleRecord } from './release/promotion.ts';
import {
  commitRelease,
  currentPublication,
  listMissing,
  publicationStatus,
  putObject,
  readObject
} from './release/publication.ts';
import { learnerPageEntrypoint, serveLearnerPage } from './release/learner-page.ts';
import { syncProgress } from './progress/progress.ts';
import { handleSubmissions } from './submissions.ts';
import { receiveKofi } from './support.ts';
import { receiveAttempt } from './usage/issue-attempts.ts';
import { receiveReport } from './usage/issue-reports.ts';
import { receiveFaultReports } from './usage/fault-reports.ts';
import { receiveUsage } from './usage/usage-upload.ts';
import { everyMinute, maintenance } from './operations/maintenance.ts';
import { handleReminders } from './reminders/reminders.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function handleApi(request: Request, env: Env, url: URL, ctx?: ExecutionContext): Promise<Response> {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/v1/health' && method === 'GET') {
    await env.DB.prepare('SELECT 1').first();
    return json({ ok: true });
  }
  if (path.startsWith('/api/v1/publish/')) {
    if (path === '/api/v1/publish/check' && method === 'POST') {
      await requirePublisher(request, env);
      const { passed } = await readJson(request);
      if (typeof passed !== 'boolean') throw new HttpError(400, 'INVALID_RESULT');
      afterAnswer(ctx, signal(env, { deploy: passed ? 0 : 1 }, Date.now()));
      return json({ ok: true });
    }
    if (path === '/api/v1/publish/reset-check-account' && method === 'POST')
      return resetCheckAccount(request, env, url);
    if (path === '/api/v1/publish/missing' && method === 'POST') return listMissing(request, env);
    if (path === '/api/v1/publish/commit' && method === 'POST') return commitRelease(request, env, ctx);
    if (path === '/api/v1/publish/status' && method === 'GET') return publicationStatus(request, env);
    if (path.startsWith('/api/v1/publish/objects/') && method === 'PUT')
      return putObject(request, env, path.slice('/api/v1/publish/objects/'.length));
    if (path.startsWith('/api/v1/publish/objects/') && method === 'GET')
      return readObject(request, env, path.slice('/api/v1/publish/objects/'.length));
    if (path.startsWith('/api/v1/publish/records/') && (method === 'GET' || method === 'POST'))
      return handleRecord(request, env, path.slice('/api/v1/publish/records/'.length));
    throw new HttpError(404, 'NOT_FOUND');
  }

  // Google's answer arrives as a top-level navigation; it carries no cookie-authenticated write.
  if (path === '/api/v1/auth/google/callback' && method === 'GET') return googleCallback(request, env, url, ctx);
  if (path === '/api/v1/auth/google/dev-account' && method === 'GET') return devAccountPage(env, url);

  // Server-to-server: authenticated by Ko-fi's verification token, not by a cookie, so no Origin check.
  if (path === '/api/v1/webhooks/ko-fi' && method === 'POST') return receiveKofi(request, env);

  // Cookie-authenticated writes must come from this origin.
  if (!SAFE_METHODS.has(method) && request.headers.get('Origin') !== url.origin) {
    throw new HttpError(403, 'BAD_ORIGIN', 'Request origin not allowed.');
  }

  if (path === '/api/v1/auth/options' && method === 'GET') {
    const [settings, load] = await Promise.all([signUpOptions(env), currentLoad(env)]);
    const options: SignInOptions = {
      signUp: settings.mode,
      ...(load.active ? { highLoad: true } : {}),
      humanCheck: humanCheckEnabled(env) ? { siteKey: env.TURNSTILE_SITE_KEY! } : null,
      google: googleEnabled(env) ? { signUp: settings.chosen } : null,
      adminCodes: await adminCodesAllowed(env),
      passkeys: passkeySite(env, url) !== null
    };
    return json(options);
  }
  if (path === '/api/v1/auth/invitation' && method === 'POST') {
    const { status, seats } = await inspectInvitation(request, env, (await readJson(request)).invitation, Date.now());
    return json({ status, seats });
  }
  const invitationRoute = /^\/api\/v1\/invitations(?:\/([a-f0-9-]{36}))?$/.exec(path);
  if (invitationRoute)
    return handleInvitations(request, env, await requireUser(request, env), false, invitationRoute[1]);
  if (path === '/api/v1/auth/request' && method === 'POST') return requestCode(request, env, ctx);
  if (path === '/api/v1/auth/verify' && method === 'POST') return verifyCode(request, env, ctx);
  if (path === '/api/v1/auth/google/start' && method === 'POST') return startGoogle(request, env, url);
  if (path === '/api/v1/auth/google/collect' && method === 'POST') return collectGoogle(request, env);
  if (path === '/api/v1/auth/passkey/options' && method === 'POST')
    return passkeyQuestion(request, env, url, 'learner');
  if (path === '/api/v1/auth/passkey' && method === 'POST') return passkeySignIn(request, env, url, 'learner', ctx);
  if (path === '/api/v1/auth/admin-passkey/options' && method === 'POST')
    return passkeyQuestion(request, env, url, 'admin');
  if (path === '/api/v1/auth/admin-passkey' && method === 'POST') return passkeySignIn(request, env, url, 'admin', ctx);
  const passkeyRoute = /^\/api\/v1\/passkeys(\/.*)?$/.exec(path);
  if (passkeyRoute)
    return handlePasskeys(request, env, url, await requireUser(request, env), 'learner', passkeyRoute[1] ?? '', ctx);
  if (path === '/api/v1/auth/logout' && method === 'POST') return signOut(request, env, false);
  if (path === '/api/v1/auth/logout-all' && method === 'POST') return signOut(request, env, true);
  if (path === '/api/v1/me' && method === 'GET') {
    const user = await getUser(request, env);
    if (!user) return fail(401, 'SIGNED_OUT', 'Sign in to continue.');
    const me: MeResponse = {
      invitations: await invitationSummary(env, user, Date.now()),
      user: { id: user.id, email: user.email, role: user.role }
    };
    if (user.role === 'admin') me.adminAccess = await adminAccess(env, user);
    // The learner app asks once a day: a session in use keeps its cookie (decision 0106)
    const cookie = renewedSessionCookie(request, env);
    return json(me, 200, cookie ? { 'Set-Cookie': cookie } : {});
  }
  if (path.startsWith('/api/v1/submissions')) return handleSubmissions(request, env, path);
  if (path === '/api/v1/issue-attempts' && method === 'POST') return receiveAttempt(request, env);
  if (path === '/api/v1/issue-reports' && method === 'POST') return receiveReport(request, env);
  if (path === '/api/v1/usage' && method === 'POST') return receiveUsage(request, env, ctx);
  if (path === '/api/v1/fault-reports' && method === 'POST') return receiveFaultReports(request, env, ctx);
  if (path === '/api/v1/progress/sync' && method === 'POST')
    return syncProgress(request, env, Date.now(), ctx ? backgroundLoad(env, ctx) : false);
  if (path === '/api/v1/push-key' || path === '/api/v1/push-subscriptions') return handleReminders(request, env, path);
  if (path.startsWith('/api/v1/admin/')) return handleAdmin(request, env, path, ctx);
  throw new HttpError(404, 'NOT_FOUND');
}

async function serveAdmin(request: Request, env: Env, url: URL): Promise<Response> {
  if (url.pathname === '/admin') return Response.redirect(`${url.origin}/admin/`, 308);
  const isFile = /\.[a-z0-9]+$/i.test(url.pathname);
  const target = isFile ? url : new URL('/admin/', url.origin);
  const res = await env.ASSETS.fetch(new Request(target, request));
  if (res.status === 404) return fail(404, 'NOT_FOUND');
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', url.pathname.startsWith('/admin/assets/') ? IMMUTABLE : REVALIDATE);
  return out;
}

/**
 * Routes with a limiter of their own: sending and checking codes, Google, passkeys, invitations (AUTH_LIMITER and D1 limits),
 * the publisher (its token) and webhooks (their senders' secrets). Every other API call and the learner page count
 * against the per-network request limiter, sign-in options and sign-out included.
 */
const OWN_LIMITER =
  /^\/api\/v1\/(?:auth\/(?:request|verify|invitation|google\/|(?:admin-)?passkey)|publish\/|webhooks\/)/;

function limitedRequest(path: string): boolean {
  if (OWN_LIMITER.test(path)) return false;
  return path.startsWith('/api/') || !/\.[a-z0-9]+$/i.test(path);
}

async function route(request: Request, env: Env, url: URL, ctx?: ExecutionContext): Promise<Response> {
  const path = url.pathname;

  if (
    limitedRequest(path) &&
    !isObjectPath(path) &&
    !(await edgeAllows(env.REQUEST_LIMITER, limitedNetwork(request, env)))
  ) {
    throw new HttpError(429, 'RATE_LIMITED', 'Too many requests. Try again in a minute.', 60);
  }
  if (path.startsWith('/api/')) return handleApi(request, env, url, ctx);
  if (path === '/sw.js') {
    const res = await env.ASSETS.fetch(new Request(new URL('/sw.js', url.origin), request));
    const out = new Response(res.body, res);
    // Revalidated at every check, never reused unchecked: the unchanged worker answers 304 instead of its bytes (0306)
    out.headers.set('Cache-Control', REVALIDATE);
    out.headers.set('Service-Worker-Allowed', '/');
    return out;
  }
  if (path === '/privacy' && (request.method === 'GET' || request.method === 'HEAD')) return privacyPage(request, env);
  if (path === '/admin' || path.startsWith('/admin/')) return serveAdmin(request, env, url);
  if (isObjectPath(path)) return serveObject(request, env, path, ctx);
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, 'METHOD_NOT_ALLOWED');
  if (/\.[a-z0-9]+$/i.test(path)) {
    const res = await env.ASSETS.fetch(request);
    return res.status === 404 ? notFound() : res;
  }
  return serveLearnerPage(request, env, currentPublication, ctx);
}

/** The learner page's edge entrypoint: Workers Cache keeps its answers until a publication purges them (0306) */
export const LearnerPage = learnerPageEntrypoint((env) => currentPublication(env));

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      const url = new URL(request.url);
      return edgePolicy(url.pathname, attachRenewal(request, withSecurityHeaders(await route(request, env, url, ctx))));
    } catch (err) {
      // A site asking phones to come back later (BUSY, decision 0480) is working as meant, not failing
      if (!(err instanceof HttpError) || (err.status >= 500 && err.code !== 'BUSY')) {
        afterAnswer(ctx, countEvent(env, 'server.error'));
        if (err instanceof Error && /D1_ERROR|SQLITE_BUSY|SQLITE_FULL/.test(err.message))
          afterAnswer(ctx, signal(env, { database: 1 }, Date.now()));
      }
      if (err instanceof HttpError) return withSecurityHeaders(fail(err.status, err.code, err.message, err.retryAfter));
      // The error itself, so Workers Logs keeps its stack and groups it under Issues (decision 0116)
      console.error('unhandled', err instanceof Error ? err : String(err));
      return withSecurityHeaders(fail(500, 'SERVER_ERROR', 'Something went wrong. Try again.'));
    }
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (_controller.cron === '* * * * *') ctx.waitUntil(everyMinute(env));
    else ctx.waitUntil(maintenance(env, _controller.scheduledTime));
  }
} satisfies ExportedHandler<Env>;
