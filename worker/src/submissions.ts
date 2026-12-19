/**
 * Learner submissions. Only an expression the learner chose to share (Keep private switched off)
 * reaches the server: term, meaning and explanation language. Private notes never leave the device.
 */
import { DAY_MS } from '@fluent/shared/time';
import type { SubmissionView } from '@fluent/shared/api';
import type { Env } from './env.ts';
import { requireUser } from './sign-in/auth.ts';
import { exceededLimit } from './sign-in/protection.ts';
import { randomId } from './crypto.ts';
import { HttpError, json, readJson, str } from './http.ts';

const LANGS = new Set(['en', 'pt-BR', 'es', 'fr']);

export async function handleSubmissions(request: Request, env: Env, path: string): Promise<Response> {
  const user = await requireUser(request, env);
  const parts = path.split('/').filter(Boolean); // api v1 submissions [clientId] [withdraw]
  const clientId = parts[3];

  if (request.method === 'GET' && parts[3] === 'mine') {
    const { results } = await env.DB.prepare(
      `SELECT id, client_id AS clientId, term, meaning, explanation_language AS explanationLanguage, status,
              created_at AS createdAt, resolved_at AS resolvedAt, resolution_note AS resolutionNote
         FROM submissions WHERE user_id = ? ORDER BY created_at DESC LIMIT 500`
    )
      .bind(user.id)
      .all<SubmissionView>();
    return json({ submissions: results });
  }

  if (request.method === 'POST' && !clientId) {
    const limited = await exceededLimit(env, [{ bucket: `submit:${user.id}`, max: 60, windowMs: DAY_MS }]);
    if (limited)
      throw new HttpError(429, 'RATE_LIMITED', 'Too many suggestions today. Try again tomorrow.', limited.retryAfter);
    const body = await readJson(request);
    const id = str(body.clientId, 64);
    const term = str(body.term, 120);
    const meaning = str(body.meaning, 500) ?? '';
    const lang =
      typeof body.explanationLanguage === 'string' && LANGS.has(body.explanationLanguage)
        ? body.explanationLanguage
        : 'en';
    if (!id || !/^[A-Za-z0-9-]+$/.test(id) || !term) throw new HttpError(400, 'INVALID_REQUEST');
    // Idempotent: a retried outbox delivery returns the existing record.
    await env.DB.prepare(
      `INSERT INTO submissions (id, user_id, client_id, term, meaning, explanation_language, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'with_editor', ?) ON CONFLICT (user_id, client_id) DO NOTHING`
    )
      .bind(randomId(), user.id, id, term, meaning, lang, Date.now())
      .run();
    const row = await env.DB.prepare(`SELECT id, status FROM submissions WHERE user_id = ? AND client_id = ?`)
      .bind(user.id, id)
      .first();
    return json({ submission: row }, 201);
  }

  if (request.method === 'POST' && clientId && parts[4] === 'withdraw') {
    await env.DB.prepare(
      `UPDATE submissions SET status = 'withdrawn', resolved_at = ? WHERE user_id = ? AND client_id = ? AND status = 'with_editor'`
    )
      .bind(Date.now(), user.id, clientId)
      .run();
    return json({ withdrawn: clientId });
  }

  throw new HttpError(404, 'NOT_FOUND');
}
