import { afterEach, describe, expect, it, vi } from 'vitest';
import { SIGN_IN_CHECK_INTERVAL_MS, confirmSignIn, signInCheckDue } from './sign-in-check.ts';

const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status }))
  );

afterEach(() => vi.unstubAllGlobals());

describe('the daily sign-in check', () => {
  const now = Date.UTC(2027, 5, 1, 12);
  it('is due once a day, and when it never ran or the clock went back', () => {
    expect(signInCheckDue(undefined, now)).toBe(true);
    expect(signInCheckDue(now - SIGN_IN_CHECK_INTERVAL_MS + 1, now)).toBe(false);
    expect(signInCheckDue(now - SIGN_IN_CHECK_INTERVAL_MS, now)).toBe(true);
    expect(signInCheckDue(now + 60_000, now)).toBe(true);
  });

  it('ends a sign-in only on the Worker’s own signed-out answer', async () => {
    answer(200, { user: { id: 'u1', email: 'a@b.c', role: 'learner' } });
    expect(await confirmSignIn()).toBe('signed-in');
    answer(401, { error: 'SIGNED_OUT', message: 'Sign in to continue.' });
    expect(await confirmSignIn()).toBe('ended');
    answer(401, { error: 'SOMETHING_ELSE' });
    expect(await confirmSignIn()).toBe('unknown');
    answer(503, { error: 'SERVER_ERROR' });
    expect(await confirmSignIn()).toBe('unknown');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );
    expect(await confirmSignIn()).toBe('unknown');
  });
});
