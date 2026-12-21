// A busy site asks phones to send their statistics later (decision 0460)
import { describe, expect, it, vi } from 'vitest';
import { USAGE_BUSY_RETRY_S, emptyDay } from '@fluent/shared/usage';
import { utcDay } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { HttpError } from '../http.ts';
import { comeBackLater, receiveUsage } from './usage.ts';

vi.mock('../sign-in/auth.ts', () => ({ requireUser: async () => ({ id: 'learner-1' }) }));
vi.mock('../sign-in/protection.ts', () => ({ exceededLimit: async () => null }));

const upload = () =>
  new Request('https://fluent.invalid/api/v1/usage', {
    method: 'POST',
    body: JSON.stringify({
      accountId: 'learner-1',
      installId: '0f8c2a6e-4b1d-4c2e-9a7f-3d5e6f708192',
      days: [{ day: utcDay(), revision: 1, data: emptyDay(utcDay()) }]
    })
  });

describe('statistics wait while Fluent is busy', () => {
  it('draws the wait between half an hour and two hours', () => {
    expect(comeBackLater(0).retryAfter).toBe(USAGE_BUSY_RETRY_S[0]);
    expect(comeBackLater(1).retryAfter).toBe(USAGE_BUSY_RETRY_S[1]);
    expect(comeBackLater(0.5).status).toBe(503);
  });

  it('answers 503 with Retry-After when the database is overloaded, and passes any other error on', async () => {
    const statement = { bind: () => statement, first: async () => null };
    const env = (error: Error) =>
      ({ DB: { prepare: () => statement, batch: () => Promise.reject(error) } }) as unknown as Env;
    const busy = await receiveUsage(upload(), env(new Error('D1_ERROR: Database is overloaded.'))).catch((e) => e);
    expect(busy).toBeInstanceOf(HttpError);
    expect(busy.status).toBe(503);
    expect(busy.retryAfter).toBeGreaterThanOrEqual(USAGE_BUSY_RETRY_S[0]);
    expect(busy.retryAfter).toBeLessThanOrEqual(USAGE_BUSY_RETRY_S[1]);
    const other = await receiveUsage(upload(), env(new Error('D1_ERROR: no such table'))).catch((e) => e);
    expect(other).not.toBeInstanceOf(HttpError);
  });
});
