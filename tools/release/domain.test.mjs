import { describe, expect, it } from 'vitest';
import {
  CACHED_NOT_FOUND,
  cleanDomain,
  domainConfig,
  oldAddressFor,
  oldAddressProblem,
  waitUntilDomainAnswers,
  waitUntilOldAddressIs
} from './domain.mjs';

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

describe('the old address in a deploy (0500)', () => {
  const routes = [{ pattern: 'fluent.barolab.dev', custom_domain: true }];
  const on = { workers_dev: true, routes };
  const off = { workers_dev: false, routes };

  it('belongs to the site known by the domain, and a domain without one has none', () => {
    expect(oldAddressFor('fluent.barolab.dev')?.old).toBe('https://fluent.jfbaro.workers.dev');
    expect(oldAddressFor('staging.fluent.barolab.dev')?.old).toBe('https://fluent-staging.jfbaro.workers.dev');
    expect(oldAddressFor('fluent.example.dev')).toBeNull();
    expect(oldAddressFor(null)).toBeNull();
  });

  it('may be deployed while it stays on', () => {
    expect(oldAddressProblem(on)).toBeNull();
    expect(oldAddressProblem({ workers_dev: true })).toBeNull();
  });

  it('may be deployed off only as setup turned it off, on purpose', () => {
    expect(oldAddressProblem(off, { oldAddressOff: '2027-01-30' })).toBeNull();
  });

  it('is never turned off by a hand edit the record does not know', () => {
    for (const config of [{ workers_dev: false }, {}, off])
      expect(oldAddressProblem(config)).toMatch(/by hand[\s\S]*--old-address off/);
  });

  it('refuses a configuration that disagrees with the record that it is off', () => {
    for (const config of [on, { workers_dev: true }, {}])
      expect(oldAddressProblem(config, { oldAddressOff: '2027-01-30' })).toMatch(/2027-01-30[\s\S]*agree/);
  });
});

describe('the old address after setup changed it (0500)', () => {
  const fluent = async () => ({ status: 200, text: async () => '# Fluent: link previews\n' });
  const gone = async () => ({ status: 404, text: async () => 'There is nothing here yet' });
  const sleep = async () => {};

  it('is waited for until it stops serving Fluent, or serves it again', async () => {
    const answers = [fluent, fluent, gone];
    expect(
      await waitUntilOldAddressIs('https://fluent.jfbaro.workers.dev', 'off', {
        fetchImpl: () => answers.shift()(),
        sleep
      })
    ).toBe(3);
    const refused = async () => Promise.reject(new TypeError('fetch failed'));
    const unreachable = [fluent, refused];
    expect(
      await waitUntilOldAddressIs('https://fluent.jfbaro.workers.dev', 'off', {
        fetchImpl: () => unreachable.shift()(),
        sleep
      })
    ).toBe(2);
    const back = [gone, fluent];
    expect(
      await waitUntilOldAddressIs('https://fluent.jfbaro.workers.dev', 'on', { fetchImpl: () => back.shift()(), sleep })
    ).toBe(2);
  });

  it('points at the dashboard when it does not follow', async () => {
    const wait = (state, fetchImpl) =>
      waitUntilOldAddressIs('https://fluent.jfbaro.workers.dev', state, {
        fetchImpl,
        sleep,
        timeoutMs: 10_000,
        everyMs: 10_000
      });
    await expect(wait('off', fluent)).rejects.toThrow(/still serves Fluent[\s\S]*should be disabled/);
    await expect(wait('on', gone)).rejects.toThrow(/HTTP 404[\s\S]*should be enabled/);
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
