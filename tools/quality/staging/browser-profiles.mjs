/** Use only Fluent's two private staging profiles. Chrome owns sign-in and session renewal (0488). */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { STAGING_ORIGIN, browserHeaders, readAccounts } from './policies.mjs';

const ACCOUNT_FILE = '.fluent/staging-check-accounts.json';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export function accountsOnMac() {
  if (process.env.CI || process.platform !== 'darwin') throw Error('Run this check on the trusted Mac.');
  try {
    const { learner, admin } = JSON.parse(readFileSync(ACCOUNT_FILE, 'utf8'));
    if (
      ![learner, admin].every((email) => typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      learner.toLowerCase() === admin.toLowerCase()
    )
      throw Error();
    return { learner: learner.toLowerCase(), admin: admin.toLowerCase() };
  } catch {
    throw Error('Set distinct learner and admin addresses in ' + ACCOUNT_FILE + '. See docs/operations/deploy.md.');
  }
}

function profile(role) {
  const directory = join(homedir(), 'Library', 'Application Support', 'Fluent', 'Staging checks', role);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const info = lstatSync(directory);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077) !== 0)
    throw Error('A staging profile needs a private directory.');
  return directory;
}

async function open(role) {
  return chromium.launchPersistentContext(profile(role), {
    channel: 'chrome',
    headless: true,
    chromiumSandbox: true,
    // Use the same OS storage as the interactive browser.
    ignoreDefaultArgs: ['--use-mock-keychain', '--password-store=basic']
  });
}

export function signIn(role) {
  if (role !== 'admin' && role !== 'learner') throw Error('Choose learner or admin to open a staging profile.');
  const path = role === 'admin' ? '/admin/' : '/sign-in';
  console.error(
    'Sign in to Fluent staging as ' +
      role +
      ' in the new Chrome window. When signed in, quit that Chrome instance (Cmd+Q). Do not sign out.'
  );
  execFileSync(
    CHROME,
    [
      '--user-data-dir=' + profile(role),
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=430,820',
      STAGING_ORIGIN + path
    ],
    { stdio: 'ignore' }
  );
}

// The browser applies its own HttpOnly cookies. Never export its storage or copy a session to a workflow.
export async function browserPolicies(accounts = accountsOnMac(), launch = open, login = signIn) {
  const profiles = new Map();
  async function close(role) {
    const browser = profiles.get(role);
    profiles.delete(role);
    await browser?.close();
  }
  async function read(role, url, marker) {
    async function request() {
      if (!profiles.has(role)) profiles.set(role, await launch(role));
      return profiles.get(role).request.get(url, {
        headers: { 'x-fluent-scan': marker },
        maxRedirects: 0,
        maxRetries: 0,
        timeout: 10000
      });
    }
    let reply = await request();
    if (url === STAGING_ORIGIN + '/api/v1/me' && reply.status() === 401 && login) {
      await reply.dispose();
      await close(role);
      await login(role);
      reply = await request();
    }
    try {
      const status = reply.status();
      const headers = browserHeaders(reply.headers());
      const body = status === 200 && url.includes('/api/') ? await reply.body() : null;
      return new Response(body, { status, headers });
    } finally {
      await reply.dispose();
    }
  }
  try {
    return await readAccounts(read, randomUUID(), accounts);
  } finally {
    await Promise.all([...profiles.keys()].map(close));
  }
}
