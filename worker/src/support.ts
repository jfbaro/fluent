/**
 * Ko-fi support payments (docs/decisions/0013-support-the-creator.md).
 *
 *   POST /api/v1/webhooks/ko-fi   Ko-fi reports a tip, membership payment, shop order or commission
 *   GET  /api/v1/admin/support    totals per currency and recent supporters for the admin
 *
 * Ko-fi sends application/x-www-form-urlencoded with one field, `data`, holding JSON that carries the
 * verification token from the Ko-fi webhooks page. It expects a 200 and retries with the same message_id
 * otherwise, so storage is keyed by message_id.
 */
import type { SupportReport } from '@fluent/shared/api';
import type { Env } from './env.ts';
import { hmac, safeEqual } from './crypto.ts';
import { HttpError, json, parseJsonObject, readBody, str } from './http.ts';
import { DAY_MS } from '@fluent/shared/time';

const TYPES = new Set(['Donation', 'Subscription', 'Shop Order', 'Commission']);

interface KofiPayment {
  verification_token?: unknown;
  message_id?: unknown;
  kofi_transaction_id?: unknown;
  timestamp?: unknown;
  type?: unknown;
  is_public?: unknown;
  from_name?: unknown;
  message?: unknown;
  amount?: unknown;
  currency?: unknown;
  tier_name?: unknown;
  is_first_subscription_payment?: unknown;
}

async function sameSecret(env: Env, given: string, expected: string): Promise<boolean> {
  // Compare MACs so the time taken does not depend on the secret.
  const [a, b] = await Promise.all([hmac(env.SESSION_PEPPER, given), hmac(env.SESSION_PEPPER, expected)]);
  return safeEqual(a, b);
}

export async function receiveKofi(request: Request, env: Env): Promise<Response> {
  if (!env.KOFI_VERIFICATION_TOKEN) throw new HttpError(404, 'NOT_FOUND');
  const body = await readBody(request, 65_536);
  let payment: KofiPayment;
  try {
    const form = await new Response(body, {
      headers: { 'Content-Type': request.headers.get('Content-Type') ?? '' }
    }).formData();
    payment = parseJsonObject<KofiPayment>(String(form.get('data') ?? ''));
  } catch {
    throw new HttpError(400, 'INVALID_PAYLOAD');
  }
  if (
    typeof payment.verification_token !== 'string' ||
    !(await sameSecret(env, payment.verification_token, env.KOFI_VERIFICATION_TOKEN))
  ) {
    throw new HttpError(401, 'UNAUTHORIZED');
  }
  const messageId = str(payment.message_id, 80);
  const transactionId = str(payment.kofi_transaction_id, 80);
  const type = typeof payment.type === 'string' && TYPES.has(payment.type) ? payment.type : null;
  const amount =
    typeof payment.amount === 'string' && /^\d{1,9}(\.\d{1,4})?$/.test(payment.amount) ? payment.amount : null;
  const currency =
    typeof payment.currency === 'string' && /^[A-Z]{3}$/.test(payment.currency) ? payment.currency : null;
  const paidAt = typeof payment.timestamp === 'string' ? Date.parse(payment.timestamp) : NaN;
  if (!messageId || !transactionId || !type || !amount || !currency || Number.isNaN(paidAt))
    throw new HttpError(400, 'INVALID_PAYLOAD');

  await env.DB.prepare(
    `INSERT OR IGNORE INTO support_payments
       (message_id, transaction_id, type, from_name, message, amount, currency, tier_name, is_first_subscription_payment, paid_at, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      messageId,
      transactionId,
      type,
      str(payment.from_name, 120) ?? 'Anonymous',
      payment.is_public === true ? str(payment.message, 500) : null,
      amount,
      currency,
      str(payment.tier_name, 120),
      payment.is_first_subscription_payment === true ? 1 : 0,
      paidAt,
      Date.now()
    )
    .run();
  return json({ received: true });
}

interface Row {
  type: string;
  from_name: string;
  message: string | null;
  amount: string;
  currency: string;
  tier_name: string | null;
  paid_at: number;
}

function totals(rows: Row[]): SupportReport['allTime'] {
  const by = new Map<string, { amount: number; count: number }>();
  for (const r of rows) {
    const t = by.get(r.currency) ?? by.set(r.currency, { amount: 0, count: 0 }).get(r.currency)!;
    t.amount += Number(r.amount);
    t.count += 1;
  }
  return [...by]
    .map(([currency, t]) => ({ currency, amount: Math.round(t.amount * 100) / 100, count: t.count }))
    .sort((a, b) => b.count - a.count);
}

export async function supportReport(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT type, from_name, message, amount, currency, tier_name, paid_at FROM support_payments ORDER BY paid_at DESC LIMIT 5000`
  ).all<Row>();
  const since = Date.now() - 30 * DAY_MS;
  const report: SupportReport = {
    configured: !!env.KOFI_VERIFICATION_TOKEN,
    allTime: totals(results),
    last30Days: totals(results.filter((r) => r.paid_at >= since)),
    recent: results.slice(0, 20).map((r) => ({
      type: r.type,
      name: r.from_name,
      message: r.message,
      amount: r.amount,
      currency: r.currency,
      tier: r.tier_name,
      paidAt: r.paid_at
    }))
  };
  return json(report);
}
