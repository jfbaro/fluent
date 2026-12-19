import { describe, expect, it } from 'vitest';
import { random } from '../support/phones.mjs';
import { percentile, timings } from './client.mjs';
import { plan, population } from './learners.mjs';
import { busiestSecond, mailbox } from './mailbox.mjs';

const resend = (body, key) =>
  new Request('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: JSON.stringify(body)
  });
const email = (to, code) => ({ to, text: `Your code\n\n${code}\n\nIt works for ten minutes.` });

describe('crowd test (0263)', () => {
  it('accepts only the listed sizes, never a destination or extra argument', () => {
    expect(['50', '200', '1k', '3k'].map((size) => population([size]))).toEqual([50, 200, 1000, 3000]);
    for (const args of [[], ['0'], ['1K'], ['50', 'https://example.com'], ['constructor'], ['toString']])
      expect(() => population(args)).toThrow();
  });

  it('draws the same crowd from the same seed', () => {
    const crowd = (seed) => {
      const r = random(seed);
      return Array.from({ length: 200 }, (_, i) => plan(i + 1, r));
    };
    expect(crowd(7)).toEqual(crowd(7));
    const kinds = crowd(7).map((p) => p.kind);
    for (const kind of ['legacy', 'signUp', 'existing']) expect(kinds).toContain(kind);
    expect(crowd(7).every((p) => p.devices >= 1 && p.devices <= 3)).toBe(true);
  });

  it('finds the busiest second and the percentiles the report shows', () => {
    expect(busiestSecond([])).toBe(0);
    expect(busiestSecond([0, 100, 999, 1000, 1500, 1999])).toBe(3);
    expect(busiestSecond([0, 10, 20, 990, 2000])).toBe(4);
    expect(percentile([], 95)).toBe(0);
    expect(timings([5, 1, 4, 2, 3])).toEqual({ count: 5, p50: 3, p95: 5, p99: 5, max: 5 });
  });

  it('acts as Resend: one email per key, ten requests a second, nothing to another host', async () => {
    const mail = mailbox({ random: random(1), latencyMs: [0, 1] });
    const first = await mail.outbound(resend(email('a@crowd-check.net', '123456'), 'k1'));
    const again = await mail.outbound(resend(email('a@crowd-check.net', '123456'), 'k1'));
    expect(await again.json()).toEqual(await first.json());
    await expect(mail.nextCode('a@crowd-check.net')).resolves.toMatchObject({ code: '123456' });
    expect((await mail.outbound(new Request('https://example.com/', { method: 'POST' }))).status).toBe(403);
    const burst = await Promise.all(
      Array.from({ length: 10 }, (_, i) => mail.outbound(resend(email(`b${i}@crowd-check.net`, '654321'), 'b' + i)))
    );
    expect(burst.map((res) => res.status).filter((s) => s === 429)).toHaveLength(2);
    expect(mail.summary()).toMatchObject({
      emails: 9,
      duplicateEmails: 0,
      repeatsAnsweredOnce: 1,
      refusedByResendPace: 2,
      otherHosts: 1
    });
  });
});
