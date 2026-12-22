/** Exercise the private profile path all the way to the two offline inputs without real sign-in (0488). */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { browserPolicies } from './browser-profiles.mjs';
import { capture } from './capture.mjs';
import { prepare, requireMainOnly } from './prepare.mjs';
import { encodeSample } from './sample.mjs';
import { STAGING_ORIGIN } from './policies.mjs';

const accounts = { learner: 'user@example.invalid', admin: 'owner@example.invalid' };
const commit = 'd'.repeat(40);
const manifest = JSON.stringify({ releaseId: '0'.repeat(16) });
const manifestSha = createHash('sha256').update(manifest).digest('hex');
const manifestKey = 'releases/manifest.' + manifestSha.slice(0, 32) + '.json';
const release = { generation: 35, releaseId: '0'.repeat(16), manifestSha, manifestKey };
const page =
  '<meta name="fluent-release-manifest" content="/' +
  manifestKey +
  '"><meta name="fluent-release-manifest-sha256" content="' +
  manifestSha +
  '">';
function publicGet(generation = 35) {
  return vi.fn(async (url, opts) => {
    expect(opts.redirect).toBe('error');
    expect(opts.headers).toBeUndefined();
    if (url === STAGING_ORIGIN + '/')
      return new Response(page, { headers: { 'x-fluent-publication': String(generation) } });
    expect(url).toBe(STAGING_ORIGIN + '/' + manifestKey);
    return new Response(manifest);
  });
}

function profiles({ expired, refused, wrong, roleMismatch, access = true, generation = 35, reflected, renewals } = {}) {
  const reads = [],
    closed = [];
  let needsLogin = expired;
  const login = vi.fn(async () => {
    needsLogin = null;
  });
  const launch = vi.fn(async (role) => ({
    close: async () => closed.push(role),
    request: {
      get: async (url, options) => {
        reads.push({ role, url, options });
        const api = url.includes('/api/');
        const body = JSON.stringify({
          user: { role: roleMismatch ? 'admin' : role, email: wrong ? 'other@example.invalid' : accounts[role] },
          adminAccess: role === 'admin' && access,
          publication: { generation },
          private: 'private profile body'
        });
        return {
          status: () => refused ?? (role === needsLogin ? 401 : 200),
          headers: () => ({
            'content-type': api ? 'application/json' : 'text/html',
            'cache-control': reflected ?? 'private, no-store',
            'set-cookie': renewals ?? 'private browser cookie',
            'x-fluent-publication': '35',
            'x-unexpected': 'private header'
          }),
          body: async () => Buffer.from(body),
          dispose: async () => {}
        };
      }
    }
  }));
  const collect = () => browserPolicies(accounts, launch, login);
  return { login, launch, reads, closed, collect };
}
const environment = ({ id, value }) => ({
  STAGING_SAMPLE_ID: id,
  STAGING_BROWSER_SAMPLE: value,
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_RUN_ATTEMPT: '1',
  GITHUB_RUN_NUMBER: '77',
  GITHUB_WORKFLOW: 'Verify staging',
  GITHUB_SHA: commit
});

it('uses the correct profile for all five reads and sends only response policies to the protected environment', async () => {
  const { collect, reads, login, closed } = profiles();
  const send = vi.fn();
  const { id, generation } = await prepare(commit, 'Verify staging', {
    check: vi.fn(),
    collect,
    publication: async () => release,
    next: () => 77,
    send
  });
  expect(generation).toBe('35');
  expect(login).not.toHaveBeenCalled();
  expect(closed.sort()).toEqual(['admin', 'learner']);
  expect(reads.map(({ role, url }) => [role, url.slice(STAGING_ORIGIN.length)])).toEqual([
    ['learner', '/api/v1/me'],
    ['admin', '/api/v1/me'],
    ['learner', '/'],
    ['admin', '/admin/'],
    ['admin', '/api/v1/admin/overview']
  ]);
  const marker = reads[0].options.headers['x-fluent-scan'];
  expect(marker).toBeTruthy();
  for (const { url, options } of reads) {
    expect(new URL(url).origin).toBe(STAGING_ORIGIN);
    expect(options.headers).toEqual({ 'x-fluent-scan': marker });
    expect(options).toMatchObject({ maxRedirects: 0, maxRetries: 0 });
  }
  expect(send).toHaveBeenCalledOnce();
  const [scope, name, value] = send.mock.calls[0];
  expect([scope, name]).toEqual(['staging-security', 'STAGING_BROWSER_SAMPLE']);
  const filtered = Buffer.from(value, 'base64url').toString();
  for (const privateValue of [
    marker,
    ...Object.values(accounts),
    'private profile body',
    'private header',
    'private browser cookie',
    'set-cookie',
    'x-unexpected'
  ])
    expect(filtered).not.toContain(privateValue);
  const get = publicGet();
  const result = await capture(environment({ id, value }), get);
  expect(get).toHaveBeenCalledTimes(2);
  expect(result.log.comment).toBe('35');
  expect(result.log.entries).toHaveLength(6);
  expect(result.log.entries[4].request.url).toBe('https://admin.invalid/api/v1/admin/overview');
  expect(result.log.entries[4].response.headers).toContainEqual({ name: 'cache-control', value: 'private, no-store' });
  expect(result.log.entries[5].request.url).toBe('https://control.invalid/');
});

it.each(['learner', 'admin'])(
  'opens sign-in just for the signed-out %s and verifies the new session',
  async (expired) => {
    const { collect, login, closed, reads } = profiles({ expired });
    expect((await collect()).generation).toBe('35');
    expect(login.mock.calls).toEqual([[expired]]);
    expect(closed.filter((role) => role === expired)).toHaveLength(2);
    expect(reads.filter(({ url, role }) => role === expired && url.endsWith('/me'))).toHaveLength(2);
  }
);

it('stops before upload on the wrong account, role, access, release, reflected data or service failure', async () => {
  for (const options of [
    { wrong: true },
    { roleMismatch: true },
    { access: false },
    { generation: 36 },
    { reflected: 'private@example.invalid' },
    { reflected: 'a'.repeat(64) },
    { refused: 302 },
    { refused: 403 },
    { refused: 429 },
    { refused: 503 },
    { refused: 401 }
  ]) {
    const { collect, login, launch, closed } = profiles(options);
    const send = vi.fn();
    await expect(
      prepare(commit, 'Verify staging', {
        check: vi.fn(),
        collect,
        publication: async () => release,
        next: () => 77,
        send
      })
    ).rejects.toThrow(/staging/i);
    expect(send).not.toHaveBeenCalled();
    expect(login).toHaveBeenCalledTimes(options.refused === 401 ? 1 : 0);
    expect(closed.length).toBe(launch.mock.calls.length);
  }
});

it('refuses stale or mismatched evidence, including when the remote session secrets are configured', async () => {
  const sample = await profiles().collect();
  const env = environment(encodeSample(sample, release, commit, 'Verify staging', 77));
  for (const changes of [
    { STAGING_BROWSER_SAMPLE: '' },
    { STAGING_SAMPLE_ID: '0'.repeat(64) },
    { GITHUB_SHA: 'e'.repeat(40) },
    { GITHUB_WORKFLOW: 'Weekly security' },
    { GITHUB_WORKFLOW: 'CI' },
    { GITHUB_EVENT_NAME: 'schedule' },
    { GITHUB_RUN_ATTEMPT: '2' },
    environment(encodeSample(sample, release, commit, 'Verify staging', 77, Date.now() - 16 * 60000)),
    environment(encodeSample(sample, release, commit, 'Verify staging', 77, Date.now() + 60000))
  ]) {
    const get = vi.fn();
    await expect(capture({ ...env, SCAN_HEADER_SECRET: 'fixture', ...changes }, get)).rejects.toThrow(/evidence/);
    expect(get).not.toHaveBeenCalled();
  }
  await expect(capture(env, publicGet(36))).rejects.toThrow(/release/);
  expect(() =>
    encodeSample({ ...sample, rows: sample.rows.slice(1) }, release, commit, 'Verify staging', 77)
  ).toThrow();
  expect(() =>
    encodeSample({ ...sample, rows: [...sample.rows].reverse() }, release, commit, 'Verify staging', 77)
  ).toThrow();
  expect(() => encodeSample(sample, release, commit, 'CI', 77)).toThrow();
  sample.rows[0].headers['set-cookie'] = 'no';
  expect(() => encodeSample(sample, release, commit, 'Verify staging', 77)).toThrow();
});

it('refuses account access before checking that the GitHub environment is limited to main', async () => {
  const policy = { deployment_branch_policy: { custom_branch_policies: true, protected_branches: false } };
  const branch = { name: 'main', type: 'branch' };
  const validate =
    (rules, first = policy) =>
    () =>
      requireMainOnly((path) => (path ? { total_count: rules.length, branch_policies: rules } : first));
  expect(validate([branch])).not.toThrow();
  for (const check of [
    validate([]),
    validate([branch, branch]),
    validate([{ ...branch, type: 'tag' }]),
    validate([{ ...branch, name: 'other' }]),
    validate([branch], {})
  ]) {
    const collect = vi.fn();
    await expect(prepare(commit, 'Verify staging', { check, collect })).rejects.toThrow(/main/);
    expect(collect).not.toHaveBeenCalled();
  }
});

it('does not give the local capture step either hosted session or pass the digest as a shell command', () => {
  const job = readFileSync('.github/workflows/staging-security.yml', 'utf8').split('id: capture')[1].split('run:')[0];
  expect(job).toContain('STAGING_SAMPLE_ID: ${{ github.event.inputs.staging_sample }}');
  expect(job).toContain(
    "STAGING_BROWSER_SAMPLE: ${{ github.event.inputs.staging_sample && secrets.STAGING_BROWSER_SAMPLE || '' }}"
  );
  for (const key of ['STAGING_LEARNER_SESSION', 'STAGING_ADMIN_SESSION', 'SCAN_HEADER_SECRET'])
    expect(job).toContain(key + ': ${{ !github.event.inputs.staging_sample && secrets.' + key + " || '' }}");
});

it('cannot reuse the same staging headers on a second dispatch of the same commit (R487)', async () => {
  const sample = await profiles().collect();
  const first = environment(encodeSample(sample, release, commit, 'Verify staging', 77));
  await expect(capture({ ...first, GITHUB_RUN_NUMBER: '77' }, publicGet())).resolves.toBeDefined();
  const get = vi.fn();
  await expect(capture({ ...first, GITHUB_RUN_NUMBER: '78' }, get)).rejects.toThrow(/evidence/);
  expect(get).not.toHaveBeenCalled();
});

it('accepts multiple browser renewals without copying any cookie into the sample (R488)', async () => {
  const renewals = 'first=one; HttpOnly\nsecond=two; HttpOnly';
  const { collect, login } = profiles({ renewals });
  const sample = await collect();
  expect(sample.generation).toBe('35');
  expect(sample.rows).toHaveLength(5);
  expect(login).not.toHaveBeenCalled();
  expect(JSON.stringify(sample)).not.toMatch(/first=one|second=two|set-cookie|HttpOnly/);
});
