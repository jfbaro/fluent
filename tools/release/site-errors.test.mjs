import { describe, expect, it } from 'vitest';
import { collectScriptErrors, isCloudflareBeaconBlock } from './site-errors.mjs';

const POLICY = `"script-src 'self' https://challenges.cloudflare.com"`;
/** Chrome's older wording, still used for some blocked scripts */
const refused = (url, directive = POLICY) =>
  `Refused to load the script '${url}' because it violates the following Content Security Policy directive: ${directive}. Note that 'script-src-elem' was not explicitly set, so 'script-src' is used as a fallback.`;
/**
 * What Playwright's Chrome writes when the policy blocks the beacon, as the Mac printed it on staging (15 December 2026)
 * and as the same Chrome wrote it here, word for word, for a page under the policy `script-src 'self'
 * https://challenges.cloudflare.com`
 */
const loading = (url, directive = POLICY) =>
  `Loading the script '${url}' violates the following Content Security Policy directive: ${directive}. Note that 'script-src-elem' was not explicitly set, so 'script-src' is used as a fallback. The action has been blocked.`;
const VERSIONED = 'https://static.cloudflareinsights.com/beacon.min.js/vce701823e78c4301a35b7e07294d87301792088814092';

/** A page that only reports what it is told, the way Playwright's page does */
function fakePage() {
  const listeners = {};
  return {
    on: (event, listener) => void (listeners[event] = listener),
    console: (text, type = 'error', url = '') =>
      listeners.console({ type: () => type, text: () => text, location: () => ({ url }) }),
    pageerror: (message) => listeners.pageerror({ message })
  };
}

describe('the refusal of Cloudflare’s Web Analytics beacon', () => {
  it('is the beacon script, with or without the version and token Cloudflare adds, in either of Chrome’s wordings', () => {
    for (const url of [
      'https://static.cloudflareinsights.com/beacon.min.js',
      VERSIONED,
      'https://static.cloudflareinsights.com/beacon.min.js?token=SITE_TOKEN'
    ])
      for (const say of [refused, loading]) expect(isCloudflareBeaconBlock(say(url)), `${say.name} ${url}`).toBe(true);
  });

  it('does not depend on what Chrome writes between the policy and the end', () => {
    const start = `Loading the script '${VERSIONED}' violates the following Content Security Policy directive: ${POLICY}.`;
    for (const rest of ['', ' ... The action has been blocked.', ' Something Chrome adds in a later version.'])
      expect(isCloudflareBeaconBlock(start + rest), rest).toBe(true);
  });

  it('is no other script, from Cloudflare or from anywhere', () => {
    for (const url of [
      'https://static.cloudflareinsights.com/other.js',
      'https://static.cloudflareinsights.com/beacon.min.jsx',
      'https://static.cloudflareinsights.com.example.com/beacon.min.js',
      'https://example.com/beacon.min.js',
      'https://static.cloudflareinsights.com/',
      'https://fluent.barolab.dev/assets/app.js'
    ])
      for (const say of [refused, loading]) expect(isCloudflareBeaconBlock(say(url)), `${say.name} ${url}`).toBe(false);
  });

  it('is no other message, even one that names the beacon', () => {
    for (const text of [
      "Refused to connect to 'https://cloudflareinsights.com/cdn-cgi/rum' because it violates the following Content Security Policy directive: \"connect-src 'self'\".",
      'Refused to execute inline script because it violates the following Content Security Policy directive: "script-src \'self\'".',
      "Refused to load the image 'https://static.cloudflareinsights.com/beacon.min.js' because it violates the following Content Security Policy directive: \"img-src 'self'\".",
      "Loading the image 'https://static.cloudflareinsights.com/beacon.min.js' violates the following Content Security Policy directive: \"img-src 'self'\". The action has been blocked.",
      `Loading the script '${VERSIONED}' failed.`,
      `Failed to load the script '${VERSIONED}': the server responded with a status of 500`,
      `Uncaught TypeError: x is not a function (${VERSIONED})`,
      'Failed to load resource: the server responded with a status of 500 ()',
      ''
    ])
      expect(isCloudflareBeaconBlock(text), text).toBe(false);
  });
});

describe('the script errors the outside check collects', () => {
  it('skips Cloudflare’s Web Analytics beacon, as Chrome words it on staging, and nothing else (R161)', () => {
    const page = fakePage();
    const said = [];
    const errors = collectScriptErrors(page, (line) => said.push(line));

    page.console(loading(VERSIONED));
    page.console(refused(VERSIONED));
    expect(errors).toEqual([]);
    expect(said).toHaveLength(1);

    const other = loading('https://static.cloudflareinsights.com/other.js');
    const elsewhere = loading('https://example.com/beacon.min.js');
    const connect =
      "Refused to connect to 'https://example.com/' because it violates the following Content Security Policy directive";
    page.console(other);
    page.console(elsewhere);
    page.console(connect);
    page.console('Something broke');
    page.pageerror('Uncaught ReferenceError: x is not defined');
    expect(errors).toEqual([other, elsewhere, connect, 'Something broke', 'Uncaught ReferenceError: x is not defined']);
  });

  it('names the request that failed, without its query', () => {
    const page = fakePage();
    const errors = collectScriptErrors(page, () => undefined);
    const lost = 'Failed to load resource: net::ERR_INTERNET_DISCONNECTED';
    page.console(lost, 'error', 'https://fluent.example/api/v1/usage?token=secret');
    page.console('Something broke', 'error', 'https://fluent.example/assets/app.js');
    expect(errors).toEqual([`${lost} (/api/v1/usage)`, 'Something broke']);
  });

  it('leaves out what the page only logs', () => {
    const page = fakePage();
    const errors = collectScriptErrors(page, () => undefined);
    page.console('Loaded', 'log');
    page.console('Careful', 'warning');
    expect(errors).toEqual([]);
  });
});
