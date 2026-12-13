import { describe, expect, it } from 'vitest';
import type { Env } from './env.ts';
import { googleEnabled, startGoogle, verifiedEmail } from './google.ts';

const env = (over: Partial<Env> = {}): Env =>
  ({
    OTP_DELIVERY: 'admin-relay',
    GOOGLE_CLIENT_ID: 'client.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'secret',
    ...over
  }) as Env;

const NOW = 1_800_000_000_000;
const attempt = { code_verifier: 'v'.repeat(64), nonce: 'n1' };
const url = new URL('https://fluent.example.workers.dev/api/v1/auth/google/callback?code=c');

const b64 = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const idToken = (claims: Record<string, unknown>) => `${b64({ alg: 'RS256' })}.${b64(claims)}.sig`;
const good = {
  iss: 'https://accounts.google.com',
  aud: 'client.apps.googleusercontent.com',
  exp: NOW / 1000 + 600,
  nonce: 'n1',
  email: 'Ana@Example.com',
  email_verified: true
};

/** A token endpoint that answers with these claims and records what it was sent */
function google(claims: Record<string, unknown>, status = 200) {
  const sent: URLSearchParams[] = [];
  const fetcher = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(new URLSearchParams(String(init?.body)));
    return new Response(JSON.stringify({ id_token: idToken(claims) }), { status });
  }) as typeof fetch;
  return { fetcher, sent };
}

describe('Google sign-in', () => {
  it('is on only with a client ID and secret, or the local stand-in', () => {
    expect(googleEnabled(env())).toBe(true);
    expect(googleEnabled(env({ GOOGLE_CLIENT_SECRET: undefined }))).toBe(false);
    expect(googleEnabled(env({ GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined }))).toBe(false);
    expect(googleEnabled(env({ OTP_DELIVERY: 'dev-log', GOOGLE_CLIENT_ID: undefined }))).toBe(true);
  });

  it('without a Google client, says so in plain words, never a bare error code', async () => {
    const off = env({ GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined });
    const start = new Request('https://fluent.example.workers.dev/api/v1/auth/google/start', { method: 'POST' });
    await expect(startGoogle(start, off, new URL(start.url))).rejects.toMatchObject({
      status: 404,
      code: 'GOOGLE_NOT_SET_UP',
      message: 'Sign in with Google is not set up on this site.'
    });
  });

  it('exchanges the code with PKCE and returns the verified address, normalized', async () => {
    const { fetcher, sent } = google(good);
    expect(await verifiedEmail(env(), url, 'c', attempt, NOW, fetcher)).toBe('ana@example.com');
    expect(sent[0]!.get('code_verifier')).toBe(attempt.code_verifier);
    expect(sent[0]!.get('redirect_uri')).toBe('https://fluent.example.workers.dev/api/v1/auth/google/callback');
    expect(sent[0]!.get('client_secret')).toBe('secret');
  });

  it('says unverified when Google has not confirmed the address', async () => {
    const { fetcher } = google({ ...good, email_verified: false });
    expect(await verifiedEmail(env(), url, 'c', attempt, NOW, fetcher)).toBe('unverified');
  });

  for (const [what, claims] of [
    ['another client', { ...good, aud: 'someone-else' }],
    ['another issuer', { ...good, iss: 'https://evil.example' }],
    ['another attempt', { ...good, nonce: 'n2' }],
    ['an expired token', { ...good, exp: NOW / 1000 - 1 }]
  ] as const) {
    it(`refuses a token for ${what}`, async () => {
      const { fetcher } = google(claims);
      await expect(verifiedEmail(env(), url, 'c', attempt, NOW, fetcher)).rejects.toThrow();
    });
  }

  it('refuses when Google refuses the code', async () => {
    const { fetcher } = google(good, 400);
    await expect(verifiedEmail(env(), url, 'c', attempt, NOW, fetcher)).rejects.toThrow();
  });
});
