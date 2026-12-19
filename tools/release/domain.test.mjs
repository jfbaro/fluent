import { describe, expect, it } from 'vitest';
import { CACHED_NOT_FOUND, cleanDomain, domainConfig, oldAddressProblem, waitUntilDomainAnswers } from './domain.mjs';

describe('the domain a site is given', () => {
  it('is a bare host name in lower case', () => {
    expect(cleanDomain(' Fluent.BaroLab.dev ')).toBe('fluent.barolab.dev');
    expect(cleanDomain('staging.fluent.barolab.dev')).toBe('staging.fluent.barolab.dev');
  });

  it('is none for nothing', () => {
    for (const nothing of [undefined, null, '', '  ']) expect(cleanDomain(nothing)).toBeNull();
  });

  it('refuses what is not a host name, before anything is deployed', () => {
    for (const bad of [
      'https://fluent.barolab.dev',
      'fluent.barolab.dev/admin',
      'fluent',
      'fluent.barolab.dev:8787',
      'a b.dev',
      '-x.barolab.dev'
    ])
      expect(() => cleanDomain(bad), bad).toThrow(/not a host name/);
  });

  it('refuses a workers.dev address: that one is free and always on', () => {
    expect(() => cleanDomain('fluent.jfbaro.workers.dev')).toThrow(/already served/);
  });
});

describe('what a domain adds to a site (0123)', () => {
  it('is a custom domain and the address the site is known by', () => {
    expect(domainConfig('fluent.barolab.dev')).toEqual({
      routes: [{ pattern: 'fluent.barolab.dev', custom_domain: true }],
      vars: { PUBLIC_ORIGIN: 'https://fluent.barolab.dev' }
    });
  });

  it('is nothing without a domain', () => {
    expect(domainConfig(null)).toEqual({ routes: undefined, vars: {} });
  });
});

describe('the old address', () => {
  it('may be deployed while it stays on', () => {
    expect(
      oldAddressProblem({ workers_dev: true, routes: [{ pattern: 'fluent.barolab.dev', custom_domain: true }] })
    ).toBeNull();
  });

  it('is never turned off: a phone installed from it would stop updating for good', () => {
    for (const config of [{ workers_dev: false }, {}]) expect(oldAddressProblem(config)).toMatch(/workers_dev/);
  });
});

describe('waiting for a new address to answer', () => {
  const robots = (status = 200, body = '# Fluent: link previews may read the learner page\nUser-agent: *\n') => ({
    status,
    text: async () => body
  });
  const clock = () => {
    const slept = [];
    return { slept, sleep: async (ms) => void slept.push(ms) };
  };

  it('returns at the first answer from Fluent', async () => {
    const { sleep, slept } = clock();
    const tries = await waitUntilDomainAnswers('https://fluent.barolab.dev', {
      fetchImpl: async () => robots(),
      sleep
    });
    expect([tries, slept]).toEqual([1, []]);
  });

  it('keeps trying through DNS and certificate errors, and answers from somewhere else, until Fluent answers', async () => {
    const answers = [
      () => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })),
      () =>
        Promise.reject(
          Object.assign(new TypeError('fetch failed'), { cause: { code: 'ERR_TLS_CERT_ALTNAME_INVALID' } })
        ),
      async () => robots(404, 'Not found'),
      async () => robots(200, '<html>parking page</html>'),
      async () => robots()
    ];
    const { sleep, slept } = clock();
    const logged = [];
    const tries = await waitUntilDomainAnswers('https://fluent.barolab.dev', {
      fetchImpl: () => answers.shift()(),
      sleep,
      log: (line) => logged.push(line)
    });
    expect(tries).toBe(5);
    expect(slept).toHaveLength(4);
    expect(logged).toHaveLength(1);
  });

  it('gives up with what it last saw, and says the old address is untouched', async () => {
    const { sleep } = clock();
    await expect(
      waitUntilDomainAnswers('https://fluent.barolab.dev', {
        fetchImpl: async () =>
          Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })),
        sleep,
        timeoutMs: 30_000,
        everyMs: 10_000
      })
    ).rejects.toThrow(/ENOTFOUND[\s\S]*workers\.dev address is untouched/);
  });

  it('says a cached "no such name" can be the reason, only when the name was not found', async () => {
    const { sleep } = clock();
    const fails = (code) => async () =>
      Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code } }));
    const wait = (code) =>
      waitUntilDomainAnswers('https://fluent.barolab.dev', {
        fetchImpl: fails(code),
        sleep,
        timeoutMs: 10_000,
        everyMs: 10_000
      });
    await expect(wait('ENOTFOUND')).rejects.toThrow(CACHED_NOT_FOUND);
    await expect(wait('ECONNRESET')).rejects.not.toThrow(CACHED_NOT_FOUND);
  });
});
