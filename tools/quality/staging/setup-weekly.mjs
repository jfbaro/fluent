/** Start a separate, normal Google sign-in for one weekly check account (0022, 0489). */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { setEnvironmentSecret } from '../../release/github-secret.mjs';
import { accountsOnMac } from './browser-profiles.mjs';
import { ENVIRONMENT, requireMainOnly } from './prepare.mjs';
import { STAGING_ORIGIN } from './policies.mjs';

const GOOGLE = STAGING_ORIGIN + '/api/v1/auth/google/';
const NAME = '__Host-fluent_session=';
const SECRET = { learner: 'STAGING_LEARNER_SESSION', admin: 'STAGING_ADMIN_SESSION' };

function accountChooser(address) {
  const url = new URL(address);
  if (
    url.origin !== 'https://accounts.google.com' ||
    url.pathname !== '/o/oauth2/v2/auth' ||
    url.username ||
    url.password ||
    url.hash
  )
    throw Error();
  for (const [name, expected] of Object.entries({
    redirect_uri: GOOGLE + 'callback',
    response_type: 'code',
    scope: 'openid email',
    prompt: 'select_account'
  })) {
    if (url.searchParams.getAll(name).length !== 1 || url.searchParams.get(name) !== expected) throw Error();
  }
  return url.href;
}

// Only the new session issued to this client. No browser storage or Google credential is read.
function issuedSession(response) {
  const matches = response.headers.getSetCookie().filter((field) => field.startsWith(NAME));
  if (matches.length !== 1) throw Error();
  const [pair, ...attributes] = matches[0].split(/;\s*/);
  const value = pair.slice(NAME.length);
  if (
    !/^[\w-]{1,80}\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(value) ||
    !['Secure', 'HttpOnly', 'Path=/'].every((item) => attributes.includes(item)) ||
    attributes.some((item) => /^domain=/i.test(item))
  )
    throw Error();
  return value;
}

export async function setupWeekly(
  role,
  {
    accounts = accountsOnMac(),
    check = requireMainOnly,
    request = fetch,
    wait = sleep,
    open = (url) => execFileSync('/usr/bin/open', [url], { stdio: 'ignore' }),
    send = setEnvironmentSecret
  } = {}
) {
  if (!Object.hasOwn(SECRET, role)) throw Error('Choose learner or admin.');
  check();
  const handoff = randomBytes(32).toString('hex');
  const options = () => ({ redirect: 'error', signal: AbortSignal.timeout(12000) });
  const post = (step, body) =>
    request(GOOGLE + step, {
      ...options(),
      method: 'POST',
      headers: { origin: STAGING_ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
  const intended = (user) => user?.role === role && user.email?.toLowerCase() === accounts[role];
  let stage = 'start Google sign-in';
  try {
    const start = await post('start', { handoff, returnTo: role });
    if (start.status !== 200) throw Error();
    open(accountChooser((await start.json()).url));
    stage = 'complete Google sign-in';
    // The Worker gives an attempt ten minutes. Do not retry a refused sign-in.
    const deadline = Date.now() + 10 * 60 * 1000;
    while (Date.now() < deadline) {
      await wait(5000);
      const reply = await post('collect', { handoff });
      if (reply.status === 202) {
        await reply.body?.cancel();
        continue;
      }
      if (reply.status !== 200) throw Error();
      stage = 'confirm the configured test account';
      if (!intended((await reply.json()).user)) throw Error();
      const session = issuedSession(reply);
      stage = 'verify the new staging session';
      const me = await request(STAGING_ORIGIN + '/api/v1/me', {
        ...options(),
        method: 'GET',
        headers: { cookie: NAME + session, 'x-fluent-scan': crypto.randomUUID() }
      });
      if (me.status !== 200 || issuedSession(me) !== session) throw Error();
      const body = await me.json();
      if (!intended(body.user) || (role === 'admin' && body.adminAccess !== true)) throw Error();
      stage = 'save the session in the protected GitHub environment';
      check();
      send(ENVIRONMENT, SECRET[role], session);
      return;
    }
    throw Error();
  } catch {
    throw Error('Could not ' + stage + ' for staging ' + role + '.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [role, ...extra] = process.argv.slice(2);
  if (extra.length || !Object.hasOwn(SECRET, role)) throw Error('Usage: npm run setup:weekly -- learner|admin');
  if (
    process.env.CI ||
    process.platform !== 'darwin' ||
    process.env.GH_DEBUG ||
    (process.env.GH_HOST && process.env.GH_HOST !== 'github.com')
  )
    throw Error('Use the trusted Mac and GitHub.com with debugging off.');
  console.log(
    'Choose only the dedicated staging ' + role + ' account in Google. This creates a separate session for GitHub.'
  );
  await setupWeekly(role);
  console.log('Verified the new staging ' + role + ' session and saved it for the weekly review.');
}
