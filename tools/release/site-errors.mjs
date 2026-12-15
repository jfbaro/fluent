/**
 * What the outside check counts as a script error on the learner's page (decision 0063), and the one thing it does not.
 *
 * Cloudflare can add its Web Analytics beacon to a page at the edge, and does so on an address that is a Custom Domain
 * (decision 0123), never on workers.dev. Fluent's Content Security Policy keeps that script out, rightly, and Chrome
 * writes a console error for the refusal. That refusal is not a fault of Fluent, so the check skips it and says so;
 * the lasting fix is in the Cloudflare dashboard (docs/operations/deploy.md, Own domain). Every other console error,
 * every uncaught exception and every other refused script still fails the check.
 */

const BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';
const REFUSED_SCRIPT =
  /^Refused to load the script '([^']*)' because it violates the following Content Security Policy directive/;

/** True for Chrome's refusal of Cloudflare's Web Analytics beacon, and for no other message */
export function isCloudflareBeaconBlock(text) {
  const url = REFUSED_SCRIPT.exec(text)?.[1];
  return url !== undefined && (url === BEACON || url.startsWith(`${BEACON}/`) || url.startsWith(`${BEACON}?`));
}

/**
 * Starts collecting the script errors a page shows. `errors` holds them as they come; the beacon's refusal is
 * written to `log` once and left out.
 */
export function collectScriptErrors(page, log = console.log) {
  const errors = [];
  let ignored = false;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (!isCloudflareBeaconBlock(text)) return void errors.push(text);
    if (!ignored) log("  --  skipped: Cloudflare's Web Analytics beacon, which the Content Security Policy keeps out");
    ignored = true;
  });
  return errors;
}
