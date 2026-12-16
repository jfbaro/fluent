/**
 * Sends Fluent's emails through Resend's HTTP API (decision 0107): sign-in codes, and the owner's note when the daily
 * cap on new addresses is reached. Resend sends only from a domain verified in the Resend account; its test address
 * (onboarding@resend.dev) reaches no one but the account's owner, so setup refuses it. The free plan sends 100 emails a
 * day and 3,000 a month for the whole account, at most 10 requests a second.
 *
 * Each email carries an idempotency key, so the one retry after a dropped connection, a busy second or a Resend
 * outage never delivers it twice. Extra headers are a nicety: if Resend refuses an email that has them with a 422,
 * the one retry sends it without them, under another key (the same key with another body is refused), so a header
 * can never be what keeps a learner from the code.
 */
import type { Env } from './env.ts';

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

/**
 * Sends one email from `Fluent <SENDER_EMAIL>`. Throws EmailQuotaReached when Resend's quota is used up, and an Error
 * naming Resend's answer for anything else it refuses; nothing in the error repeats the address or the content.
 * @param key unique to this email, at most 256 characters; the same key within 24 hours sends nothing new
 */
export async function sendEmail(
  env: Pick<Env, 'RESEND_API_KEY' | 'SENDER_EMAIL'>,
  email: OutgoingEmail,
  key: string,
  fetcher: typeof fetch = fetch,
  pause: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms))
): Promise<void> {
  if (!env.RESEND_API_KEY || !env.SENDER_EMAIL) throw new Error('email delivery is not configured');
  const from = `Fluent <${env.SENDER_EMAIL}>`;
  let body = JSON.stringify({ from, ...email });
  let sendKey = key;
  let withHeaders = Boolean(email.headers);
  let failure = 'no answer';
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await pause(RETRY_AFTER_MS);
    let response: Response;
    try {
      response = await fetcher(RESEND_EMAILS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': sendKey
        },
        body,
        signal: AbortSignal.timeout(TRY_TIMEOUT_MS)
      });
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
      body = JSON.stringify({ from, ...email, headers: undefined });
      sendKey = `${key}/plain`.slice(0, 256);
      continue;
    }
    if (!PASSING.has(reason) && response.status < 500) break;
  }
  throw new Error(`Resend did not send it: ${failure}`);
}

/** Resend's name for an error (`daily_quota_exceeded`, `validation_error`, ...), or the status when the body has none */
async function errorName(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { name?: unknown } | null;
  return typeof body?.name === 'string' ? body.name.slice(0, 64) : `status_${response.status}`;
}
