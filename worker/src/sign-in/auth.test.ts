import { describe, expect, it } from 'vitest';
import type { Env } from '../env.ts';
import { renewedSessionCookie } from './auth.ts';

const env = { OTP_DELIVERY: 'email' } as Env;
const token = 'ab'.repeat(32);
const withCookie = (cookie: string) => new Request('https://fluent.example/api/v1/me', { headers: { Cookie: cookie } });

describe('renewedSessionCookie', () => {
  it('gives a session in use its cookie for another 180 days, with the same token', () => {
    expect(renewedSessionCookie(withCookie(`__Host-fluent_session=${token}`), env)).toBe(
      `__Host-fluent_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=15552000`
    );
  });
  it('renews nothing without a well-formed session cookie', () => {
    expect(renewedSessionCookie(withCookie('other=1'), env)).toBeNull();
    expect(renewedSessionCookie(withCookie('__Host-fluent_session=not-a-token'), env)).toBeNull();
  });
});
