/**
 * The address Fluent is known by (decision 0123).
 *
 * The Worker writes it into the page as the page's `og:url`: the site's own address when it has one, else the one the
 * page was asked on. An app installed from the old workers.dev address therefore shares, and tells a friend to open,
 * the new address, while it keeps running from the old one. A page with no usable tag (a test, a first draft of the
 * page) falls back to where it was opened from.
 */

/** The parts of `document` and `location` this reads, so a test can stand in for the page */
export interface AddressSource {
  tag: () => string | null | undefined;
  origin: string;
}

const fromPage = (): AddressSource => ({
  tag: () =>
    typeof document === 'undefined' ? null : document.querySelector('meta[property="og:url"]')?.getAttribute('content'),
  origin: location.origin
});

/** Fluent's origin, such as `https://fluent.barolab.dev`, with no path */
export function fluentOrigin(source: AddressSource = fromPage()): string {
  try {
    const url = new URL(source.tag() ?? '');
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin;
  } catch {
    // no tag, or a tag that is not an address
  }
  return source.origin;
}
