import { describe, expect, it } from 'vitest';
import {
  CACHED_NOT_FOUND,
  cleanDomain,
  domainConfig,
  oldAddressConfig,
  oldAddressOffProblems,
  oldAddressProblem,
  servesFluent,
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
  const on = { workers_dev: true, routes, vars: { OLD_ADDRESS: 'on' } };
  const off = { workers_dev: false, routes, vars: { OLD_ADDRESS: 'off' } };

  it('may be deployed while it stays on, with or without the setting the admin reads', () => {
    expect(oldAddressProblem(on)).toBeNull();
    expect(oldAddressProblem({ workers_dev: true, routes })).toBeNull();
  });

  it('may be deployed off only as setup turned it off, on purpose', () => {
    expect(oldAddressProblem(off, { oldAddressOff: '2027-01-30' })).toBeNull();
  });

  it('is never turned off by a hand edit: a phone installed from it would stop updating for good', () => {
    for (const config of [{ workers_dev: false }, {}, off, { ...on, vars: { OLD_ADDRESS: 'off' } }])
      expect(oldAddressProblem(config)).toMatch(/by hand[\s\S]*--old-address off/);
  });

  it('refuses a configuration that disagrees with the record that it is off', () => {
    for (const config of [on, { workers_dev: true }, { ...off, vars: { OLD_ADDRESS: 'on' } }])
      expect(oldAddressProblem(config, { oldAddressOff: '2027-01-30' })).toMatch(/2027-01-30[\s\S]*agree/);
  });

  it('is written the same way by setup and by deploy', () => {
    expect(oldAddressConfig(false)).toEqual({ workers_dev: true, OLD_ADDRESS: 'on' });
    expect(oldAddressConfig(true)).toEqual({ workers_dev: false, OLD_ADDRESS: 'off' });
  });
});

describe('turning the old address off (0500)', () => {
  const backAndOff = { oldAddressOff: '2027-01-10', oldAddressBackOn: '2027-01-09' };
  const staging = (facts) => oldAddressOffProblems({ site: 'staging', domain: 'staging.fluent.barolab.dev', ...facts });
  const production = (facts) =>
    oldAddressOffProblems({ site: 'production', domain: 'fluent.barolab.dev', stagingRecord: backAndOff, ...facts });

  it('waits a week of days with no browser on staging, and a month in production', () => {
    expect(staging({ lastUse: '2027-01-01', today: '2027-01-08' })).toEqual([
      'A browser used https://fluent-staging.jfbaro.workers.dev on 2027-01-01, or the count began then. It may be ' +
        'turned off from 2027-01-09, after 7 days with none.'
    ]);
    expect(staging({ lastUse: '2027-01-01', today: '2027-01-09' })).toEqual([]);
    expect(production({ lastUse: '2027-01-01', today: '2027-01-31' })[0]).toMatch(/from 2027-02-01, after 30 days/);
    expect(production({ lastUse: '2027-01-01', today: '2027-02-01' })).toEqual([]);
  });

  it('waits for the watch to start', () => {
    expect(staging({ lastUse: null, today: '2027-01-08' })[0]).toMatch(/not watched yet/);
  });

  it('turns production off only after staging, and after staging came back once', () => {
    const quiet = { lastUse: '2027-01-01', today: '2027-03-01' };
    expect(production({ ...quiet, stagingRecord: {} })).toEqual([
      expect.stringMatching(/Staging's old address is still on[\s\S]*--staging --old-address off/),
      expect.stringMatching(/never been turned back on[\s\S]*--staging --old-address on/)
    ]);
    expect(production({ ...quiet, stagingRecord: { oldAddressBackOn: '2027-01-09' } })).toHaveLength(1);
    expect(production({ ...quiet, stagingRecord: { oldAddressOff: '2027-01-08' } })).toHaveLength(1);
  });

  it('knows only the addresses listed, each for its own site', () => {
    const today = '2027-06-01';
    const lastUse = '2027-01-01';
    expect(oldAddressOffProblems({ site: 'production', domain: null, lastUse, today })[0]).toMatch(/no known old/);
    expect(oldAddressOffProblems({ site: 'production', domain: 'fluent.example.dev', lastUse, today })[0]).toMatch(
      /no known old address beside fluent\.example\.dev/
    );
    expect(oldAddressOffProblems({ site: 'staging', domain: 'fluent.barolab.dev', lastUse, today })[0]).toMatch(
      /no known old/
    );
  });
});

describe('the old address after a deploy changed it (0500)', () => {
  const fluent = async () => ({ status: 200, text: async () => '# Fluent: link previews\n' });
  const gone = async () => ({ status: 404, text: async () => 'There is nothing here yet' });
  const sleep = async () => {};

  it('is seen serving Fluent or not', async () => {
    expect(await servesFluent('https://fluent.jfbaro.workers.dev', { fetchImpl: fluent })).toBe(true);
    expect(await servesFluent('https://fluent.jfbaro.workers.dev', { fetchImpl: gone })).toBe(false);
    const refused = async () => Promise.reject(new TypeError('fetch failed'));
    expect(await servesFluent('https://fluent.jfbaro.workers.dev', { fetchImpl: refused })).toBe(false);
  });

  it('is waited for until it stops serving Fluent, or serves it again', async () => {
    const answers = [fluent, fluent, gone];
    expect(
      await waitUntilOldAddressIs('https://fluent.jfbaro.workers.dev', 'off', {
        fetchImpl: () => answers.shift()(),
        sleep
      })
    ).toBe(3);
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
