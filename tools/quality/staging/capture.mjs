/** Read only the five approved staging responses, then discard credentials and bodies (0246, 0432). */
import { isGeneration } from '../../release/checked-publication.mjs';
import { writeCachePolicies } from './nuclei.mjs';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Only this step has credentials. No URL, path or header name comes from a workflow input.
export const STAGING_ORIGIN = 'https://staging.fluent.barolab.dev';
const SESSION = /^(?:[\w-]{1,80}\.[a-f0-9]{64}\.)?[a-f0-9]{64}$/;
const HEADERS = [
  'content-type',
  'cache-control',
  'content-security-policy',
  'strict-transport-security',
  'permissions-policy',
  'referrer-policy',
  'x-frame-options',
  'x-content-type-options',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
  'access-control-allow-origin',
  'access-control-allow-credentials'
];

// The archive contains only response policy. Separate offline hosts preserve the two views of /me.
function entry(role, path, headers) {
  const host = role + '.invalid';
  const common = { httpVersion: 'HTTP/1.1', cookies: [], headersSize: -1, bodySize: 0 };
  return {
    startedDateTime: new Date().toISOString(),
    time: 0,
    request: {
      ...common,
      url: 'https://' + host + path,
      method: 'GET',
      headers: [{ name: 'Host', value: host }],
      queryString: []
    },
    response: {
      ...common,
      status: 200,
      statusText: 'OK',
      redirectURL: '',
      headers: HEADERS.filter((name) => headers.has(name)).map((name) => ({ name, value: headers.get(name) })),
      content: { size: 0, mimeType: headers.get('content-type').split(';')[0], text: '' }
    },
    cache: {},
    timings: { send: 0, wait: 0, receive: 0 }
  };
}

export async function capture(env, get = fetch) {
  const marker = env.SCAN_HEADER_SECRET;
  if (!marker) return null;
  const sessions = { learner: env.STAGING_LEARNER_SESSION, admin: env.STAGING_ADMIN_SESSION };
  if (!/^[\x21-\x7e]{1,256}$/.test(marker) || !Object.values(sessions).every((value) => SESSION.test(value)))
    throw Error('Check the staging marker and both session values.');
  const entries = [];
  async function read(role, path) {
    let reason = 'no response';
    try {
      const reply = await get(STAGING_ORIGIN + path, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: { 'x-fluent-scan': marker, cookie: '__Host-fluent_session=' + sessions[role] }
      });
      if (reply.status !== 200) {
        const status = reply.status;
        reason = Number.isInteger(status) && status >= 100 && status <= 599 ? 'HTTP ' + status : 'invalid response';
        throw Error();
      }
      reason = 'unexpected content type';
      const json = path.startsWith('/api/');
      const type = reply.headers.get('content-type')?.split(';')[0];
      if (type !== (json ? 'application/json' : 'text/html')) throw Error();
      reason = 'invalid response';
      const record = entry(role, path, reply.headers);
      if (
        record.response.headers.some(({ value }) =>
          [marker, ...Object.values(sessions)].some((secret) => value.includes(secret))
        )
      )
        throw Error();
      entries.push(record);
      if (json) return await reply.json();
      await reply.body?.cancel();
      return reply.headers.get('x-fluent-publication');
    } catch {
      // Neither a server error nor a JSON parser message belongs in a public job log.
      throw Error('Could not verify staging response for ' + role + ' at ' + path + ' (' + reason + ').');
    }
  }

  for (const role of Object.keys(sessions)) {
    const me = await read(role, '/api/v1/me');
    if (me?.user?.role !== role || (role === 'admin' && me.adminAccess !== true))
      throw Error('Check the staging ' + role + ' session and sign-in method.');
  }
  const generation = await read('learner', '/');
  await read('admin', '/admin/');
  const overview = await read('admin', '/api/v1/admin/overview');
  if (!isGeneration(generation) || overview?.publication?.generation !== Number(generation))
    throw Error('Staging did not return one consistent generation.');
  // Known missing policy. A running passive scanner must recognise this local control.
  entries.push(entry('control', '/', new Headers({ 'content-type': 'text/html' })));
  return { log: { version: '1.2', creator: { name: 'Fluent', version: '1' }, comment: generation, entries } };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const env = process.env;
  if (
    !['workflow_dispatch', 'schedule'].includes(env.GITHUB_EVENT_NAME) ||
    env.GITHUB_REF !== 'refs/heads/main' ||
    env.GITHUB_REPOSITORY !== 'jfbaro/fluent'
  )
    throw Error('Staging checks require a trusted review on main.');
  const archive = await capture(env);
  if (archive) {
    const dir = join(env.RUNNER_TEMP, 'fluent-staging');
    mkdirSync(dir, { mode: 0o700 });
    writeFileSync(join(dir, 'responses.har'), JSON.stringify(archive));
    writeCachePolicies(join(dir, 'policies'), archive);
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      'Checked both sessions on staging generation ' +
        archive.log.comment +
        '. This generation may predate the candidate.\n'
    );
  } else if (env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_WORKFLOW === 'CI') {
    // Preserve manual Full's existing result under 0246 until both staging accounts are ready.
    const note = 'Skipped staging security checks because SCAN_HEADER_SECRET is missing. No site was contacted.';
    console.log('::notice::' + note);
    appendFileSync(env.GITHUB_STEP_SUMMARY, note + '\n');
  } else {
    const note = 'INCOMPLETE. The staging marker is missing. No authenticated read was made.';
    console.error('::error::' + note);
    process.exitCode = 1;
    appendFileSync(env.GITHUB_STEP_SUMMARY, note + '\n');
  }
  appendFileSync(env.GITHUB_OUTPUT, 'review=' + (archive?.log.comment ?? 'unconfigured') + '\n');
}
