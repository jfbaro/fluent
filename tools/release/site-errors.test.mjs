import { describe, expect, it } from 'vitest';
import { collectScriptErrors, isCloudflareBeaconBlock } from './site-errors.mjs';

const refused = (url, directive = "script-src 'self'") =>
  `Refused to load the script '${url}' because it violates the following Content Security Policy directive: "${directive}". Note that 'script-src-elem' was not explicitly set, so 'script-src' is used as a fallback.`;

/** A page that only reports what it is told, the way Playwright's page does */
function fakePage() {
  const listeners = {};
  return {
    on: (event, listener) => void (listeners[event] = listener),
    console: (text, type = 'error') => listeners.console({ type: () => type, text: () => text }),
    pageerror: (message) => listeners.pageerror({ message })
  };
}

describe('the refusal of Cloudflare’s Web Analytics beacon', () => {
  it('is the beacon script, with or without the version and token Cloudflare adds', () => {
    for (const url of [
      'https://static.cloudflareinsights.com/beacon.min.js',
      'https://static.cloudflareinsights.com/beacon.min.js/vcd15cbe7772f49c399c6a5babf22c1241717689176015',
      'https://static.cloudflareinsights.com/beacon.min.js?token=SITE_TOKEN'
    ])
      expect(isCloudflareBeaconBlock(refused(url)), url).toBe(true);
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
      expect(isCloudflareBeaconBlock(refused(url)), url).toBe(false);
  });

  it('is no other message, even one that names the beacon', () => {
    for (const text of [
      "Refused to connect to 'https://cloudflareinsights.com/cdn-cgi/rum' because it violates the following Content Security Policy directive: \"connect-src 'self'\".",
      'Refused to execute inline script because it violates the following Content Security Policy directive: "script-src \'self\'".',
      "Refused to load the image 'https://static.cloudflareinsights.com/beacon.min.js' because it violates the following Content Security Policy directive: \"img-src 'self'\".",
      'Uncaught TypeError: x is not a function (https://static.cloudflareinsights.com/beacon.min.js)',
      'Failed to load resource: the server responded with a status of 500 ()',
      ''
    ])
      expect(isCloudflareBeaconBlock(text), text).toBe(false);
  });
});

describe('the script errors the outside check collects', () => {
  it('skips Cloudflare’s Web Analytics beacon and nothing else (R161)', () => {
    const page = fakePage();
    const said = [];
    const errors = collectScriptErrors(page, (line) => said.push(line));

    page.console(
      refused('https://static.cloudflareinsights.com/beacon.min.js/vcd15cbe7772f49c399c6a5babf22c1241717689176015')
    );
    page.console(
      refused('https://static.cloudflareinsights.com/beacon.min.js/vcd15cbe7772f49c399c6a5babf22c1241717689176015')
    );
    expect(errors).toEqual([]);
    expect(said).toHaveLength(1);

    const other = refused('https://static.cloudflareinsights.com/other.js');
    const connect =
      "Refused to connect to 'https://example.com/' because it violates the following Content Security Policy directive";
    page.console(other);
    page.console(connect);
    page.console('Something broke');
    page.pageerror('Uncaught ReferenceError: x is not defined');
    expect(errors).toEqual([other, connect, 'Something broke', 'Uncaught ReferenceError: x is not defined']);
  });

  it('leaves out what the page only logs', () => {
    const page = fakePage();
    const errors = collectScriptErrors(page, () => undefined);
    page.console('Loaded', 'log');
    page.console('Careful', 'warning');
    expect(errors).toEqual([]);
  });
});
