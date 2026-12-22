import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { capture } from './capture.mjs';

const env = {
  SCAN_HEADER_SECRET: crypto.randomUUID(),
  STAGING_ADMIN_SESSION: 'a'.repeat(64),
  STAGING_LEARNER_SESSION: 'learner.' + 'b'.repeat(64) + '.' + 'c'.repeat(64)
};

function fixture(url, { headers }) {
  const html = url.endsWith('/');
  const admin = headers.cookie.endsWith(env.STAGING_ADMIN_SESSION);
  const body = html
    ? 'Private page'
    : JSON.stringify({
        user: { email: 'private@example.com', role: admin ? 'admin' : 'learner' },
        adminAccess: admin,
        publication: { generation: 17 }
      });
  return new Response(body, {
    headers: {
      'content-type': html ? 'text/html; charset=utf-8' : 'application/json',
      'cache-control': 'private, no-store',
      'x-fluent-publication': '17',
      'set-cookie': headers.cookie,
      'x-extra': 'private'
    }
  });
}

const protectedSecrets = [...Object.keys(env), 'STAGING_BROWSER_SAMPLE'].sort();

it('only the protected staging job can give the capture step staging sessions', () => {
  const workflow = readFileSync('.github/workflows/staging-security.yml', 'utf8');
  const job = workflow.split('\n  staging:\n')[1];
  const caller = readFileSync('.github/workflows/verify-staging.yml', 'utf8').split('\n  staging:\n')[1];
  const full = readFileSync('.github/workflows/ci.yml', 'utf8');
  const main = "github.ref == 'refs/heads/main' && github.repository == 'jfbaro/fluent'";
  expect(caller).toContain('if: ' + main);
  expect(caller).toContain('uses: $/.github/workflows/staging-security.yml');
  // Full proves the code without a site: no staging session ever reaches it (0513)
  expect(full).not.toMatch(/staging-security|STAGING_|SCAN_HEADER_SECRET/);
  expect(job).toContain("if: (github.event_name == 'workflow_dispatch' || github.event_name == 'schedule') && " + main);
  expect(workflow).toContain('workflow_call:');
  expect(workflow).not.toMatch(/^  (pull_request|push|schedule|workflow_dispatch):/m);
  expect(job).toContain('name: staging-security');
  expect(job).toContain('deployment: false');
  for (const secret of protectedSecrets) {
    expect(workflow.split('secrets.' + secret)).toHaveLength(2);
    expect(job.split('id: capture')[1].split('run:')[0]).toContain('secrets.' + secret);
  }
  expect(job).toContain('/reports/*/*.html');
  for (const id of ['capture', 'zap', 'nuclei', 'reports']) {
    expect(job.split('id: evidence')[1]).toContain('steps.' + id + ".outcome == 'success'");
  }
  expect(job).toContain('review: ${{ steps.evidence.outputs.review }}');
  const plan = readFileSync('tools/quality/staging/zap.yaml', 'utf8');
  expect(plan).toContain('sendRequests: false');
  expect(plan.match(/- type: \S+/g)).toEqual(['- type: import', '- type: passiveScan-wait', '- type: report']);
});

it('makes no request without a marker or when a session is missing or malformed', async () => {
  const get = vi.fn();
  await expect(capture({ ...env, SCAN_HEADER_SECRET: '' }, get)).resolves.toBeNull();
  for (const bad of [
    { STAGING_LEARNER_SESSION: '' },
    { STAGING_ADMIN_SESSION: 'name=value' },
    { SCAN_HEADER_SECRET: 'a\nb' }
  ])
    await expect(capture({ ...env, ...bad }, get)).rejects.toThrow(/session/);
  expect(get).not.toHaveBeenCalled();
});

it('labels exactly five staging reads, keeps the roles separate and discards all private content', async () => {
  const get = vi.fn(fixture);
  const archive = await capture(env, get);
  expect(archive.log.comment).toBe('17');
  const origin = 'https://staging.fluent.barolab.dev';
  const expected = [
    [false, '/api/v1/me'],
    [true, '/api/v1/me'],
    [false, '/'],
    [true, '/admin/'],
    [true, '/api/v1/admin/overview']
  ];
  expect(get).toHaveBeenCalledTimes(expected.length);
  expected.forEach(([admin, path], i) => {
    const [url, options] = get.mock.calls[i];
    expect(url).toBe(origin + path);
    expect(options).toMatchObject({
      method: 'GET',
      redirect: 'error',
      headers: {
        cookie: '__Host-fluent_session=' + (admin ? env.STAGING_ADMIN_SESSION : env.STAGING_LEARNER_SESSION),
        'x-fluent-scan': env.SCAN_HEADER_SECRET
      }
    });
    const record = archive.log.entries[i];
    expect(record.request.url).toBe('https://' + (admin ? 'admin' : 'learner') + '.invalid' + path);
    expect(record.response.headers).toContainEqual({ name: 'cache-control', value: 'private, no-store' });
    expect(record.response.content.text).toBe('');
  });
  for (const secret of [...Object.values(env), 'private@example.com', 'Private page', 'set-cookie', 'x-extra', origin])
    expect(JSON.stringify(archive)).not.toContain(secret);
});

it('refuses redirects, expired or wrong roles, reflected secrets, malformed replies and changing generations', async () => {
  for (const reply of [
    Response.redirect('https://elsewhere.invalid/'),
    new Response(null, { status: 401 }),
    Response.json({ user: { role: 'admin' } }),
    Response.json({ user: { role: 'learner' } }, { headers: { 'cache-control': env.SCAN_HEADER_SECRET } }),
    new Response('private', { headers: { 'content-type': 'application/json' } })
  ]) {
    const get = vi.fn(async () => reply);
    await expect(capture(env, get)).rejects.toThrow(/staging/);
    expect(get).toHaveBeenCalledTimes(1);
  }
  await expect(
    capture(env, (...args) =>
      args[0].endsWith('/overview') ? Response.json({ publication: { generation: 18 } }) : fixture(...args)
    )
  ).rejects.toThrow(/generation/);
  await expect(
    capture(env, (url, options) =>
      url.endsWith('/me') && options.headers.cookie.endsWith(env.STAGING_ADMIN_SESSION)
        ? Response.json({ user: { role: 'admin' }, adminAccess: false })
        : fixture(url, options)
    )
  ).rejects.toThrow(/admin session/);
});

it('both callers pass only the named staging secrets to the protected job (R429)', () => {
  const policy = readFileSync('.github/workflows/staging-security.yml', 'utf8');
  const required = policy.split('\n    secrets:\n')[1]?.split('\n    outputs:')[0];
  const names = protectedSecrets;
  const mappings = names.map((name) => '      ' + name + ': ${{ secrets.' + name + ' }}');
  for (const caller of ['verify-staging', 'weekly-security']) {
    const workflow = readFileSync('.github/workflows/' + caller + '.yml', 'utf8');
    const job = workflow.split('\n  staging:\n')[1].split(/\n  [\w-]+:/)[0];
    expect(job).not.toContain('inherit');
    expect(workflow).toMatch(/workflow_dispatch:\n    inputs:\n(?: {6,}.+\n)*? {6}staging_sample:/);
    expect(job.split('\n    secrets:\n')[1]?.trimEnd().split('\n').sort()).toEqual(mappings);
    for (const name of names) expect(workflow.split('secrets.' + name)).toHaveLength(2);
  }
  expect(required?.trimEnd().split('\n').sort()).toEqual(names.map((name) => '      ' + name + ': { required: true }'));
});

it('recommends a new hosted sign-in only for the rejected profile', async () => {
  for (const role of ['learner', 'admin']) {
    for (const status of [401, 403, 429, 500]) {
      const read = vi.fn((url, options) =>
        options.headers.cookie.endsWith(env['STAGING_' + role.toUpperCase() + '_SESSION'])
          ? new Response('private', { status })
          : fixture(url, options)
      );
      const problem = await capture(env, read).catch((error) => error);
      expect(problem).toBeInstanceOf(Error);
      expect(problem.loginRole).toBe(status === 401 ? role : undefined);
      expect(read).toHaveBeenCalledTimes(role === 'admin' ? 2 : 1);
    }
  }
});

it('a failed staging read reports the role and HTTP status without private data (R485)', async () => {
  const privateText = env.STAGING_ADMIN_SESSION;
  for (const [reply, reason] of [
    ...[401, 403, 429, 503].map((status) => [
      () => new Response(privateText, { status, statusText: privateText }),
      'HTTP ' + status
    ]),
    [
      () => {
        throw Error(privateText);
      },
      'no response'
    ],
    [() => ({ status: privateText }), 'invalid response'],
    [() => new Response(privateText), 'unexpected content type'],
    [() => new Response(privateText, { headers: { 'content-type': 'application/json' } }), 'invalid response'],
    [() => Response.json({}, { headers: { 'cache-control': privateText } }), 'invalid response']
  ]) {
    const get = vi.fn().mockImplementationOnce(fixture).mockImplementationOnce(reply);
    const failure = await capture(env, get).catch((error) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure.message).toBe('Could not verify staging response for admin at /api/v1/me (' + reason + ').');
    expect(get).toHaveBeenCalledTimes(2);
  }
});
