import { describe, expect, it } from 'vitest';
import type { Env } from '../env.ts';
import { readCookie, setCookie } from '../http.ts';
import {
  browserKey,
  limitedNetwork,
  limitsApply,
  networkKey,
  newBrowserKey,
  signUpSettings,
  verifyHumanCheck
} from './protection.ts';

const env = (over: Partial<Env> = {}): Env =>
  ({
    OTP_DELIVERY: 'email',
    OTP_PEPPER: 'p'.repeat(64),
    TURNSTILE_SITE_KEY: 'site',
    TURNSTILE_SECRET_KEY: 'secret',
    ...over
  }) as Env;

const reply = (status: number, body: unknown): typeof fetch =>
  (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe('networkKey', () => {
  it('keeps IPv4 addresses whole', () => {
    expect(networkKey('203.0.113.7')).toBe('203.0.113.7');
  });
  it('limits IPv6 by its /64, however the address is written', () => {
    expect(networkKey('2001:db8:85a3:12::8a2e:370:7334')).toBe('2001:db8:85a3:12::/64');
    expect(networkKey('2001:0db8:85a3:0012:0000:8a2e:0370:7335')).toBe('2001:db8:85a3:12::/64');
    expect(networkKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(networkKey('::1')).toBe('0:0:0:0::/64');
  });
});

describe('limits in local development', () => {
  const req = (headers: Record<string, string> = {}) => new Request('http://x/', { headers });
  it('apply in production to the connecting network', () => {
    expect(limitedNetwork(req({ 'CF-Connecting-IP': '198.51.100.4' }), env())).toBe('198.51.100.4');
    expect(limitsApply(req(), env())).toBe(true);
  });
  it('apply in dev-log only to requests that name a test network', () => {
    const dev = env({ OTP_DELIVERY: 'dev-log' });
    expect(limitedNetwork(req(), dev)).toBeNull();
    expect(limitsApply(req(), dev)).toBe(false);
    expect(limitedNetwork(req({ 'X-Fluent-Test-Network': 'n1' }), dev)).toBe('n1');
    expect(limitsApply(req({ 'X-Fluent-Test-Network': 'n1' }), dev)).toBe(true);
  });
  it('ignore the test header in production', () => {
    expect(limitedNetwork(req({ 'X-Fluent-Test-Network': 'n1', 'CF-Connecting-IP': '198.51.100.4' }), env())).toBe(
      '198.51.100.4'
    );
  });
});

describe('verifyHumanCheck', () => {
  it('is off without both keys', async () => {
    expect(await verifyHumanCheck(env({ TURNSTILE_SECRET_KEY: undefined }), 'token', null)).toBe('off');
  });
  it('fails without a token, before asking Cloudflare', async () => {
    let asked = false;
    const spy = (async () => ((asked = true), new Response('{}'))) as unknown as typeof fetch;
    expect(await verifyHumanCheck(env(), undefined, null, spy)).toBe('failed');
    expect(await verifyHumanCheck(env(), 'x'.repeat(2049), null, spy)).toBe('failed');
    expect(asked).toBe(false);
  });
  it('passes when siteverify says success for the sign-in action', async () => {
    expect(await verifyHumanCheck(env(), 't', '1.2.3.4', reply(200, { success: true, action: 'sign-in' }))).toBe(
      'passed'
    );
  });
  it('fails a token made for another action or refused by siteverify', async () => {
    expect(await verifyHumanCheck(env(), 't', null, reply(200, { success: true, action: 'other' }))).toBe('failed');
    expect(
      await verifyHumanCheck(
        env(),
        't',
        null,
        reply(200, { success: false, 'error-codes': ['invalid-input-response'] })
      )
    ).toBe('failed');
  });
  it('reports Cloudflare being unreachable separately', async () => {
    expect(await verifyHumanCheck(env(), 't', null, reply(503, {}))).toBe('unavailable');
    expect(
      await verifyHumanCheck(env(), 't', null, reply(200, { success: false, 'error-codes': ['internal-error'] }))
    ).toBe('unavailable');
    const down = (async () => {
      throw new TypeError('network');
    }) as unknown as typeof fetch;
    expect(await verifyHumanCheck(env(), 't', null, down)).toBe('unavailable');
  });
  it('reproduces the test secrets locally in dev-log only', async () => {
    const dev = env({ OTP_DELIVERY: 'dev-log', TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' });
    expect(await verifyHumanCheck(dev, 'XXXX.DUMMY.TOKEN.XXXX', null)).toBe('passed');
    expect(await verifyHumanCheck(dev, 'real-token', null)).toBe('failed');
    const failing = env({ OTP_DELIVERY: 'dev-log', TURNSTILE_SECRET_KEY: '2x0000000000000000000000000000000AA' });
    expect(await verifyHumanCheck(failing, 'XXXX.DUMMY.TOKEN.XXXX', null)).toBe('failed');
  });
});

describe('cookies', () => {
  it('are __Host-, Secure and HttpOnly in production', () => {
    expect(setCookie(env(), 'fluent_session', 'v', { maxAgeS: 60, sameSite: 'Lax' })).toBe(
      '__Host-fluent_session=v; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60'
    );
  });
  it('drop only the prefix and Secure on the plain-http dev server', () => {
    expect(setCookie(env({ OTP_DELIVERY: 'dev-log' }), 'fluent_session', 'v', { maxAgeS: 60, sameSite: 'Lax' })).toBe(
      'fluent_session=v; Path=/; HttpOnly; SameSite=Lax; Max-Age=60'
    );
  });
  it('are read under the name their mode uses', () => {
    const request = new Request('http://x/', {
      headers: { Cookie: 'a=1; __Host-fluent_session=abc; fluent_session=dev' }
    });
    expect(readCookie(request, env(), 'fluent_session')).toBe('abc');
    expect(readCookie(request, env({ OTP_DELIVERY: 'dev-log' }), 'fluent_session')).toBe('dev');
  });
});

describe('browser key', () => {
  it('round-trips a key the Worker signed', async () => {
    const e = env();
    const { id, cookie } = await newBrowserKey(e);
    expect(cookie).toMatch(
      /^__Host-fluent_browser=[0-9a-f-]{36}\.[0-9a-f]{32}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=34560000$/
    );
    const value = cookie.split(';')[0]!;
    expect(await browserKey(new Request('http://x/', { headers: { Cookie: value } }), e)).toBe(id);
  });
  it('ignores a key it did not sign', async () => {
    const e = env();
    const { cookie } = await newBrowserKey(e);
    const forged = cookie.split(';')[0]!.replace(/\.[0-9a-f]{32}$/, '.' + '0'.repeat(32));
    expect(await browserKey(new Request('http://x/', { headers: { Cookie: forged } }), e)).toBeNull();
    const other = await newBrowserKey(env({ OTP_PEPPER: 'q'.repeat(64) }));
    expect(
      await browserKey(new Request('http://x/', { headers: { Cookie: other.cookie.split(';')[0]! } }), e)
    ).toBeNull();
  });
});

describe('signUpSettings', () => {
  /** A database whose app_settings table holds these values */
  const stored = (values: Record<string, string>, over: Partial<Env> = {}): Env =>
    env({
      ...over,
      DB: {
        prepare: () => ({
          all: async () => ({ results: Object.entries(values).map(([key, value]) => ({ key, value })) })
        })
      } as unknown as D1Database
    });

  it('is open with a cap of 200 when nothing is stored', async () => {
    expect(await signUpSettings(stored({}))).toEqual({ chosen: 'open', mode: 'open', dailyCap: 200 });
  });

  it('follows the red button: paused turns new people away for codes and Google alike', async () => {
    expect(await signUpSettings(stored({ signUp: 'paused', signUpDailyCap: '50' }))).toEqual({
      chosen: 'paused',
      mode: 'paused',
      dailyCap: 50
    });
  });

  it('reads the old invite-only choice as paused, which it always behaved like', async () => {
    expect((await signUpSettings(stored({ signUp: 'invite' }))).chosen).toBe('paused');
  });

  it('keeps email codes invitation only while an admin relays them, whatever the switch says', async () => {
    const relayed = await signUpSettings(stored({ signUp: 'open' }, { OTP_DELIVERY: 'admin-relay' }));
    expect(relayed).toMatchObject({ chosen: 'open', mode: 'invite' });
  });
});
