/**
 * A site's own address on a domain in the owner's Cloudflare account (decision 0123), and the end of its old one
 * (decision 0500).
 *
 * A custom domain is added to the Worker, never swapped for the free workers.dev address: a phone that installed
 * Fluent from workers.dev keeps its storage, its service worker and its sign-in there, so that address must go on
 * serving the same app, unredirected, for as long as any phone uses it. Production and staging each get a domain
 * (`fluent.example.dev`, `staging.fluent.example.dev`); the Worker answers on both addresses.
 *
 * The old address is turned off only by `setup:cloudflare -- --old-address off`, once no browser has used it for the
 * site's quiet days (staging first), and comes back unchanged with `--old-address on`. A deploy keeps whichever the
 * site's record says, and refuses a configuration edited by hand.
 */

import { setTimeout as wait } from 'node:timers/promises';
import { offAllowedFrom, oldAddressOf } from '../../packages/shared/src/old-address.ts';

/** One label of a host name: letters, digits and inner hyphens, 1 to 63 long */
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const TOP_LEVEL = /^[a-z]{2,63}$/;

/** A host name such as fluent.barolab.dev: two or more labels, no scheme, port or path (checked label by label) */
function isHostName(text) {
  const labels = text.split('.');
  return (
    text.length >= 4 &&
    text.length <= 253 &&
    labels.length >= 2 &&
    labels.every((label) => LABEL.test(label)) &&
    TOP_LEVEL.test(labels[labels.length - 1])
  );
}

/** The domain as a bare host name, or null for none; a value that is not a host name throws */
export function cleanDomain(text) {
  const domain = (text ?? '').trim().toLowerCase();
  if (!domain) return null;
  if (!isHostName(domain))
    throw new Error(
      `"${text}" is not a host name. Give it bare, for example fluent.example.dev (no https://, no path).`
    );
  if (domain.endsWith('.workers.dev'))
    throw new Error(
      `${domain} is already served for free as the Worker's own address. --domain names an address in your own domain.`
    );
  return domain;
}

/**
 * What a domain adds to a site's Wrangler configuration: the custom domain, and the address the site is known by
 * (PUBLIC_ORIGIN) so link previews and the links the app shares name it. Nothing for no domain.
 */
export function domainConfig(domain) {
  return domain
    ? { routes: [{ pattern: domain, custom_domain: true }], vars: { PUBLIC_ORIGIN: `https://${domain}` } }
    : { routes: undefined, vars: {} };
}

/** The old address of the site known by `https://<domain>`, with its quiet days, or null (decision 0500) */
export function oldAddressFor(domain) {
  return oldAddressOf(domain ? `https://${domain}` : null);
}

/** The command that turns a site's old address off or on */
export const oldAddressCommand = (site, state) =>
  `npm run setup:cloudflare --${site === 'staging' ? ' --staging' : ''} --old-address ${state}`;

/**
 * What a configuration says about the old address: `workers_dev` and the OLD_ADDRESS the Worker reads for Admin.
 * @param {boolean} off
 */
export const oldAddressConfig = (off) => ({ workers_dev: !off, OLD_ADDRESS: off ? 'off' : 'on' });

/**
 * The reason a configuration may not be deployed, or null. Installed phones stay on the address they were installed
 * from, so workers.dev is on unless the site's record says it was turned off with `--old-address off` (decision
 * 0500), which waits until no browser has used it. A hand edit of the file, either way, is refused.
 * @param {{ workers_dev?: boolean, vars?: Record<string, unknown> }} config
 * @param {{ oldAddressOff?: string }} deployment the site's record
 */
export function oldAddressProblem(config, deployment = {}) {
  const off = Boolean(deployment.oldAddressOff);
  const said = config.vars?.OLD_ADDRESS;
  if (config.workers_dev === !off && (said === undefined || said === (off ? 'off' : 'on'))) return null;
  return off
    ? `The site's record says its workers.dev address was turned off on ${deployment.oldAddressOff}, but the ` +
        'configuration says otherwise. Run setup:cloudflare with --old-address off or on so the two agree (decision 0500).'
    : 'The configuration turns the workers.dev address off by hand. Phones installed from it would stop updating for ' +
        'good. Keep "workers_dev": true; turn the address off only with setup:cloudflare --old-address off, which ' +
        'waits until no browser has used it (decision 0500).';
}

/**
 * Why the old address may not be turned off today, or nothing (decision 0500). Each site waits until no browser has
 * used its old address for its quiet days (a week on staging, a month in production). Production also waits for
 * staging: its old address must be off, and must have been turned back on once and answered, so the way back is
 * known to work before production needs it.
 * @param {{ site: 'production' | 'staging', domain: string | null, lastUse: string | null, today: string,
 *   stagingRecord?: { oldAddressOff?: string, oldAddressBackOn?: string } }} facts
 * @returns {string[]}
 */
export function oldAddressOffProblems({ site, domain, lastUse, today, stagingRecord = {} }) {
  const entry = oldAddressFor(domain);
  if (!entry || entry.site !== site)
    return [
      `${site} has no known old address${domain ? ` beside ${domain}` : ''}: packages/shared/src/old-address.ts ` +
        'lists the ones that may be turned off.'
    ];
  const problems = [];
  if (!lastUse)
    problems.push(
      `${entry.old} is not watched yet. Deploy this version to ${site}; its first scheduled run starts the count.`
    );
  else if (today < offAllowedFrom(lastUse, entry.quietDays))
    problems.push(
      `A browser used ${entry.old} on ${lastUse}, or the count began then. It may be turned off from ` +
        `${offAllowedFrom(lastUse, entry.quietDays)}, after ${entry.quietDays} days with none.`
    );
  if (site === 'production') {
    if (!stagingRecord.oldAddressOff)
      problems.push(`Staging's old address is still on. Staging goes first: ${oldAddressCommand('staging', 'off')}.`);
    if (!stagingRecord.oldAddressBackOn)
      problems.push(
        "Staging's old address has never been turned back on. Prove the way back there first: " +
          `${oldAddressCommand('staging', 'on')}, then off again.`
      );
  }
  return problems;
}

/**
 * A computer that looked for the name before Cloudflare created it keeps the answer "no such name" for a while, even
 * after the name resolves everywhere else (seen on the first staging setup, 15 December 2026).
 */
export const CACHED_NOT_FOUND =
  'If the name already resolves elsewhere (for example at 1.1.1.1), this computer cached "no such name" when it ' +
  'looked first: that clears by itself in about half an hour, or at once with ' +
  '`sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`.';

/** What answers at `address`: Fluent's own robots.txt, or what was seen instead */
async function probe(address, fetchImpl) {
  try {
    const res = await fetchImpl(`${address}/robots.txt`, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    const body = res.status === 200 ? await res.text() : '';
    if (body.includes('# Fluent:')) return { fluent: true, seen: 'Fluent' };
    return { fluent: false, seen: res.status === 200 ? 'an answer that is not Fluent' : `HTTP ${res.status}` };
  } catch (error) {
    return { fluent: false, seen: error instanceof Error ? (error.cause?.code ?? error.message) : String(error) };
  }
}

/** Whether Fluent answers at `address` now */
export async function servesFluent(address, { fetchImpl = fetch } = {}) {
  return (await probe(address, fetchImpl)).fluent;
}

/**
 * Asks every `everyMs` until Fluent answers at `address` (`wanted` true) or stops answering there (false). Resolves
 * with the number of tries; throws `failure(last seen)` when the time is up.
 */
async function waitFor(address, wanted, failure, { fetchImpl, sleep, timeoutMs, everyMs, log, waiting }) {
  let tries = 0;
  for (let waited = 0; ; waited += everyMs) {
    tries++;
    const { fluent, seen } = await probe(address, fetchImpl);
    if (fluent === wanted) return tries;
    if (waited + everyMs > timeoutMs) throw new Error(failure(seen));
    if (tries === 1) log(waiting);
    await sleep(everyMs);
  }
}

const DEFAULT_WAIT = { sleep: wait, timeoutMs: 15 * 60_000, everyMs: 10_000, log: () => {} };

/**
 * Waits until the address answers with Fluent's own robots.txt: DNS, the certificate and the route can take a few
 * minutes after a domain is added. Resolves with the number of tries; throws when the time is up.
 * @param {string} address such as https://fluent.example.dev
 */
export function waitUntilDomainAnswers(address, { fetchImpl = fetch, ...options } = {}) {
  return waitFor(
    address,
    true,
    (last) =>
      `${address} does not answer yet (${last}). The domain is added to the Worker, and the workers.dev address is ` +
      'untouched and still serving. Wait a few minutes, then run the same command again.' +
      (last === 'ENOTFOUND' ? ` ${CACHED_NOT_FOUND}` : ''),
    {
      ...DEFAULT_WAIT,
      ...options,
      fetchImpl,
      waiting: `Waiting for ${address} to answer (DNS and the certificate can take a few minutes)...`
    }
  );
}

/**
 * Waits until the old address serves Fluent again (`on`) or no longer does (`off`) after a deploy changed it
 * (decision 0500). Resolves with the number of tries; throws when the time is up.
 * @param {string} address such as https://fluent.example.workers.dev
 * @param {'on' | 'off'} state
 */
export function waitUntilOldAddressIs(address, state, { fetchImpl = fetch, ...options } = {}) {
  const on = state === 'on';
  return waitFor(
    address,
    on,
    (last) =>
      on
        ? `${address} does not serve Fluent again yet (${last}). Look at the Worker's Domains & Routes in the ` +
          'Cloudflare dashboard (workers.dev should be enabled), then run the same command again.'
        : `${address} still serves Fluent. Look at the Worker's Domains & Routes in the Cloudflare dashboard ` +
          '(workers.dev should be disabled), then run the same command again.',
    {
      ...DEFAULT_WAIT,
      ...options,
      fetchImpl,
      waiting: `Waiting for ${address} to ${on ? 'serve Fluent again' : 'stop serving Fluent'}...`
    }
  );
}
