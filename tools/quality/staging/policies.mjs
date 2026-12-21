/** One list of authenticated reads for browser profiles and dedicated test sessions (0488). */
import { isGeneration } from '../../release/checked-publication.mjs';

export const STAGING_ORIGIN = 'https://staging.fluent.barolab.dev';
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

// Playwright joins multiple Set-Cookie values with a newline. Never parse them as one HTTP header.
export function browserHeaders(fields) {
  const selected = new Headers();
  for (const name of [...HEADERS, 'x-fluent-publication']) {
    if (Object.hasOwn(fields, name)) selected.set(name, fields[name]);
  }
  return selected;
}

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

const READS = [
  ['learner', '/api/v1/me'],
  ['admin', '/api/v1/me'],
  ['learner', '/'],
  ['admin', '/admin/'],
  ['admin', '/api/v1/admin/overview']
];

function typeFor(path) {
  return path.startsWith('/api/') ? 'application/json' : 'text/html';
}

// Only these short, printable policy values can leave the account's machine.
function policies(path, headers, privateValues = []) {
  if (headers.get('content-type')?.split(';')[0] !== typeFor(path)) throw Error('unexpected content type');
  const selected = {};
  for (const name of HEADERS) {
    const value = headers.get(name);
    if (value === null) continue;
    if (
      !/^[\x20-\x7e]{0,2048}$/.test(value) ||
      /@|[a-f0-9]{64}|fluent_session|\bbearer\s/i.test(value) ||
      privateValues.some((secret) => value.includes(secret))
    )
      throw Error('Private or invalid header.');
    selected[name] = value;
  }
  return selected;
}

export async function readAccounts(read, marker, accounts, privateValues = []) {
  const rows = [];
  let generation;
  for (const [role, path] of READS) {
    let reason = 'no response';
    let body;
    try {
      const reply = await read(role, STAGING_ORIGIN + path, marker);
      if (reply.status !== 200) {
        const status = reply.status;
        reason = Number.isInteger(status) && status >= 100 && status <= 599 ? 'HTTP ' + status : 'invalid response';
        throw Error();
      }
      reason = 'unexpected content type';
      if (reply.headers.get('content-type')?.split(';')[0] !== typeFor(path)) throw Error();
      reason = 'invalid response';
      rows.push({ role, path, headers: policies(path, reply.headers, [marker, ...privateValues]) });
      if (path === '/') generation = reply.headers.get('x-fluent-publication');
      if (typeFor(path) === 'application/json') body = await reply.json();
      else await reply.body?.cancel();
    } catch {
      const failure = Error('Could not verify staging response for ' + role + ' at ' + path + ' (' + reason + ').');
      if (reason === 'HTTP 401' && path === '/api/v1/me') failure.loginRole = role;
      throw failure;
    }
    if (
      path === '/api/v1/me' &&
      (body?.user?.role !== role ||
        (role === 'admin' && body.adminAccess !== true) ||
        (accounts && body.user.email?.toLowerCase() !== accounts[role]))
    ) {
      const help = accounts ? ' Use npm run check:staging -- --login ' + role + ' to choose the correct account.' : '';
      throw Error('Check the staging ' + role + ' session and sign-in method.' + help);
    }
    if (
      path === '/api/v1/admin/overview' &&
      (!isGeneration(generation) || body?.publication?.generation !== Number(generation))
    )
      throw Error('Staging did not return one consistent generation.');
  }
  return { generation, rows };
}

// Rebuild every URL and the scanner control here. A transferred sample cannot supply either.
export function archive({ generation, rows }) {
  if (!isGeneration(generation) || !Array.isArray(rows) || rows.length !== READS.length)
    throw Error('Incomplete staging sample.');
  const entries = READS.map(([role, path], index) => {
    const row = rows[index];
    const headers = new Headers(row.headers);
    const safe = policies(path, headers);
    if (JSON.stringify(row) !== JSON.stringify({ role, path, headers: safe }))
      throw Error('Unexpected staging headers.');
    return entry(role, path, headers);
  });
  // Known missing policy. A running passive scanner must recognise this local control.
  entries.push(entry('control', '/', new Headers({ 'content-type': 'text/html' })));
  return { log: { version: '1.2', creator: { name: 'Fluent', version: '1' }, comment: generation, entries } };
}
