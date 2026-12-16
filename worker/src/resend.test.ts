import { describe, expect, it } from 'vitest';
import { EmailQuotaReached, sendEmail } from './resend.ts';

const env = { RESEND_API_KEY: 're_test_key', SENDER_EMAIL: 'login@fluent.example.com' };
const email = {
  to: 'ana@example.org',
  subject: '482916 is your Fluent verification code',
  text: 'Code: 482916',
  html: '<p>482916</p>'
};
const noPause = async () => {};

/** A Resend that gives these answers in turn (an Error is a dropped connection) and records each request */
function resend(...answers: (Response | Error)[]) {
  const sent: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(url), init: init! });
    const answer = answers[Math.min(sent.length, answers.length) - 1]!;
    if (answer instanceof Error) throw answer;
    return answer.clone();
  }) as typeof fetch;
  return { fetcher, sent };
}
const ok = () => new Response(JSON.stringify({ id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' }), { status: 200 });
const refused = (status: number, name: string) =>
  new Response(JSON.stringify({ statusCode: status, name, message: 'Refused.' }), { status });

describe('sending through Resend', () => {
  it('posts one email from Fluent at the sender address, with the key and an idempotency key', async () => {
    const { fetcher, sent } = resend(ok());
    await sendEmail(env, email, 'sign-in-code/abc', fetcher, noPause);
    expect(sent).toHaveLength(1);
    const [{ url, init }] = sent as [(typeof sent)[number]];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer re_test_key',
      'Content-Type': 'application/json',
      'Idempotency-Key': 'sign-in-code/abc'
    });
    expect(JSON.parse(String(init.body))).toEqual({ from: 'Fluent <login@fluent.example.com>', ...email });
  });

  it('tries once more with the same idempotency key after a dropped connection, a busy second or an outage', async () => {
    for (const first of [
      new TypeError('fetch failed'),
      refused(429, 'rate_limit_exceeded'),
      refused(503, 'service_unavailable')
    ]) {
      const { fetcher, sent } = resend(first, ok());
      await sendEmail(env, email, 'sign-in-code/abc', fetcher, noPause);
      expect(sent).toHaveLength(2);
      expect(sent.map((s) => (s.init.headers as Record<string, string>)['Idempotency-Key'])).toEqual([
        'sign-in-code/abc',
        'sign-in-code/abc'
      ]);
    }
  });

  it('gives up after the second try, naming only Resend’s answer', async () => {
    const { fetcher, sent } = resend(refused(503, 'service_unavailable'));
    const failure = sendEmail(env, email, 'k', fetcher, noPause);
    await expect(failure).rejects.toThrow('Resend did not send it: 503 service_unavailable');
    await expect(failure).rejects.not.toThrow(/ana@|482/);
    expect(sent).toHaveLength(2);
  });

  it('says when the daily or monthly quota is used up, without trying again', async () => {
    for (const name of ['daily_quota_exceeded', 'monthly_quota_exceeded']) {
      const { fetcher, sent } = resend(refused(429, name));
      await expect(sendEmail(env, email, 'k', fetcher, noPause)).rejects.toBeInstanceOf(EmailQuotaReached);
      expect(sent).toHaveLength(1);
    }
  });

  it('does not try again what Resend refuses for good: an unverified domain, the test address, a bad key', async () => {
    for (const [status, name] of [
      [403, 'validation_error'],
      [401, 'restricted_api_key'],
      [422, 'missing_required_field']
    ] as const) {
      const { fetcher, sent } = resend(refused(status, name));
      await expect(sendEmail(env, email, 'k', fetcher, noPause)).rejects.toThrow(
        `Resend did not send it: ${status} ${name}`
      );
      expect(sent).toHaveLength(1);
    }
  });

  it('sends extra headers, and if Resend refuses the email with them, once more without them under another key', async () => {
    const withHeader = { ...email, headers: { 'OTP-Token': '"482916"; origin="https://fluent.example.dev"' } };
    const { fetcher, sent } = resend(ok());
    await sendEmail(env, withHeader, 'sign-in-code/abc', fetcher, noPause);
    expect(JSON.parse(String(sent[0]!.init.body)).headers).toEqual(withHeader.headers);

    const refusedOnce = resend(refused(422, 'invalid_parameter'), ok());
    await sendEmail(env, withHeader, 'sign-in-code/abc', refusedOnce.fetcher, noPause);
    expect(refusedOnce.sent).toHaveLength(2);
    expect(JSON.parse(String(refusedOnce.sent[1]!.init.body))).toEqual({
      from: 'Fluent <login@fluent.example.com>',
      ...email
    });
    expect(refusedOnce.sent.map((s) => (s.init.headers as Record<string, string>)['Idempotency-Key'])).toEqual([
      'sign-in-code/abc',
      'sign-in-code/abc/plain'
    ]);

    const stillRefused = resend(refused(422, 'invalid_parameter'));
    await expect(sendEmail(env, withHeader, 'k', stillRefused.fetcher, noPause)).rejects.toThrow(
      'Resend did not send it: 422 invalid_parameter'
    );
    expect(stillRefused.sent).toHaveLength(2);
  });

  it('refuses to send without a key or a sender', async () => {
    const { fetcher, sent } = resend(ok());
    await expect(sendEmail({ SENDER_EMAIL: 'a@b.example' }, email, 'k', fetcher, noPause)).rejects.toThrow(
      'not configured'
    );
    await expect(sendEmail({ RESEND_API_KEY: 're_x', SENDER_EMAIL: '' }, email, 'k', fetcher, noPause)).rejects.toThrow(
      'not configured'
    );
    expect(sent).toHaveLength(0);
  });
});
