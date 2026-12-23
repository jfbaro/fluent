// A site that cannot take statistics now asks phones to send them later (decisions 0480 and 0570)
import { describe, expect, it, vi } from 'vitest';
import { USAGE_BUSY_RETRY_S } from '@fluent/shared/usage';
import type { Env } from '../env.ts';
import { fail, HttpError, json } from '../http.ts';
import { withSession } from '../sign-in/sessions.ts';
import { comeBackLater, receiveUsage } from './usage-upload.ts';

vi.mock('../sign-in/sessions.ts', () => ({ withSession: vi.fn() }));
vi.mock('../operations/settings.ts', () => ({ recentSettings: async () => ({ diagnostics: true }) }));

const statement = { bind: () => statement, first: async () => null, run: vi.fn(async () => ({})) };
const env = { DB: { prepare: () => statement } } as unknown as Env;
const upload = () => receiveUsage(new Request('https://fluent.invalid/api/v1/usage', { method: 'POST' }), env);

describe('statistics wait while Fluent is busy', () => {
  it('draws the wait between half an hour and two hours', () => {
    expect(comeBackLater(0).retryAfter).toBe(USAGE_BUSY_RETRY_S[0]);
    expect(comeBackLater(1).retryAfter).toBe(USAGE_BUSY_RETRY_S[1]);
    expect(comeBackLater(0.5).status).toBe(503);
  });

  it('answers 503 with Retry-After when the store cannot keep them, and counts it for the owner', async () => {
    vi.mocked(withSession).mockResolvedValue(fail(503, 'STORE_UNAVAILABLE', 'Try again shortly.', 30));
    const busy: unknown = await upload().catch((error: unknown) => error);
    expect(busy).toBeInstanceOf(HttpError);
    expect(busy).toMatchObject({ status: 503, code: 'BUSY' });
    expect((busy as HttpError).retryAfter).toBeGreaterThanOrEqual(USAGE_BUSY_RETRY_S[0]);
    expect((busy as HttpError).retryAfter).toBeLessThanOrEqual(USAGE_BUSY_RETRY_S[1]);
    expect(statement.run).toHaveBeenCalledOnce();
  });

  it('passes every other answer on as the store gave it', async () => {
    for (const answer of [json({ accepted: [] }), fail(401, 'SIGNED_OUT'), fail(429, 'RATE_LIMITED', 'Later', 60)]) {
      vi.mocked(withSession).mockResolvedValue(answer);
      expect(await upload()).toBe(answer);
    }
  });
});
