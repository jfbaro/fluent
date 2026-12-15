/**
 * A site's own address on a domain in the owner's Cloudflare account (decision 0123).
 *
 * A custom domain is added to the Worker, never swapped for the free workers.dev address: a phone that installed
 * Fluent from workers.dev keeps its storage, its service worker and its sign-in there, so that address must go on
 * serving the same app, unredirected, for as long as any phone uses it. Production and staging each get a domain
 * (`fluent.example.dev`, `staging.fluent.example.dev`); the Worker answers on both addresses.
 */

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

/**
 * The reason a configuration may not be deployed, or null. Installed phones stay on the address they were installed
 * from, so workers.dev is never turned off (decision 0123), by this tool or by a hand edit of the file.
 */
export function oldAddressProblem(config) {
  return config.workers_dev === true
    ? null
    : 'The configuration turns the workers.dev address off. Phones installed from it would stop updating for good. ' +
        'Keep "workers_dev": true (decision 0123).';
}

/**
 * A computer that looked for the name before Cloudflare created it keeps the answer "no such name" for a while, even
 * after the name resolves everywhere else (seen on the first staging setup, 15 December 2026).
 */
export const CACHED_NOT_FOUND =
  'If the name already resolves elsewhere (for example at 1.1.1.1), this computer cached "no such name" when it ' +
  'looked first: that clears by itself in about half an hour, or at once with ' +
  '`sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`.';

/**
 * Waits until the address answers with Fluent's own robots.txt: DNS, the certificate and the route can take a few
 * minutes after a domain is added. Resolves with the number of tries; throws when the time is up.
 * @param {string} address such as https://fluent.example.dev
 */
export async function waitUntilServing(
  address,
  {
    fetchImpl = fetch,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
    timeoutMs = 15 * 60_000,
    everyMs = 10_000,
    log = () => {}
  } = {}
) {
  let tries = 0;
  let last = 'no answer';
  for (let waited = 0; ; waited += everyMs) {
    tries++;
    try {
      const res = await fetchImpl(`${address}/robots.txt`, { redirect: 'manual' });
      const body = res.status === 200 ? await res.text() : '';
      if (body.includes('# Fluent:')) return tries;
      last = res.status === 200 ? 'an answer that is not Fluent' : `HTTP ${res.status}`;
    } catch (error) {
      last = error instanceof Error ? (error.cause?.code ?? error.message) : String(error);
    }
    if (waited + everyMs > timeoutMs)
      throw new Error(
        `${address} does not answer yet (${last}). The domain is added to the Worker, and the workers.dev address is ` +
          'untouched and still serving. Wait a few minutes, then run the same command again.' +
          (last === 'ENOTFOUND' ? ` ${CACHED_NOT_FOUND}` : '')
      );
    if (tries === 1) log(`Waiting for ${address} to answer (DNS and the certificate can take a few minutes)...`);
    await sleep(everyMs);
  }
}
