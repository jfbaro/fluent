/**
 * Resend transport (0107, 0240). A Worker permit covers exactly one HTTP attempt. A redirect is refused, not followed:
 * `manual` hands it back as an answer that is not ok. Cloudflare throws on `error` at the sites' compatibility date (0262).
 */
import type { Env } from '../env.ts';

const RESEND_EMAILS_URL = 'https://api.resend.com/emails';
/** How long one try may take before it counts as dropped; the person is waiting on the Send code button */
const TRY_TIMEOUT_MS = 6_000;
/** Pause before the one retry: Resend counts requests per second */
const RETRY_AFTER_MS = 1_100;

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Extra headers, such as OTP-Token (decision 0147). Dropped for one more try if Resend refuses the email (422) */
  headers?: Record<string, string>;
}

/** Resend's daily or monthly quota is used up: no email goes out until it resets (midnight UTC for the daily one) */
export class EmailQuotaReached extends Error {
  override readonly name = 'EmailQuotaReached';
}

/** Resend's error names that a second try, a moment later, can get past */
const PASSING = new Set(['rate_limit_exceeded', 'application_error', 'service_unavailable', 'internal_server_error']);
const QUOTA = new Set(['daily_quota_exceeded', 'monthly_quota_exceeded']);

export async function postMail(
  env: Pick<Env, 'RESEND_API_KEY' | 'SENDER_EMAIL'>,
  emails: OutgoingEmail[],
  key: string,
  fetcher: typeof fetch = fetch
) {
  if (!env.RESEND_API_KEY || !env.SENDER_EMAIL) throw new Error('email delivery is not configured');
  const items = emails.map((email) => ({ from: 'Fluent <' + env.SENDER_EMAIL + '>', ...email }));
  const batch = items.length > 1;
  return fetcher(RESEND_EMAILS_URL + (batch ? '/batch' : ''), {
    method: 'POST',
    redirect: 'manual',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': key
    },
    body: JSON.stringify(batch ? items : items[0]),
    signal: AbortSignal.timeout(TRY_TIMEOUT_MS)
  });
}

/** Isolated operator preflight, never used in the Worker. */
export async function sendEmail(
  env: Pick<Env, 'RESEND_API_KEY' | 'SENDER_EMAIL'>,
  email: OutgoingEmail,
  key: string,
  fetcher: typeof fetch = fetch,
  pause: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms))
): Promise<void> {
  if (!env.RESEND_API_KEY || !env.SENDER_EMAIL) throw new Error('email delivery is not configured');
  let current = email;
  let sendKey = key;
  let withHeaders = Boolean(email.headers);
  let failure = 'no answer';
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await pause(RETRY_AFTER_MS);
    let response: Response;
    try {
      response = await postMail(env, [current], sendKey, fetcher);
    } catch (error) {
      failure = `no answer (${error instanceof Error ? `${error.name}: ${error.message}` : 'fetch failed'})`;
      continue;
    }
    if (response.ok) return;
    const reason = await errorName(response);
    if (QUOTA.has(reason)) throw new EmailQuotaReached(`Resend's quota is used up: ${reason}`);
    failure = `${response.status} ${reason}`;
    if (response.status === 422 && withHeaders) {
      withHeaders = false;
      const { headers: _headers, ...plain } = email;
      current = plain;
      sendKey = `${key}/plain`.slice(0, 256);
      continue;
    }
    if (!PASSING.has(reason) && response.status < 500) break;
  }
  throw new Error(`Resend did not send it: ${failure}`);
}

/** Resend's name for an error (`daily_quota_exceeded`, `validation_error`, ...), or the status when the body has none */
export async function errorName(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { name?: unknown } | null;
  return typeof body?.name === 'string' ? body.name.slice(0, 64) : `status_${response.status}`;
}
