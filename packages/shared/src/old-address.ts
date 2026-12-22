/**
 * The free workers.dev address each site was first installed from, beside the address it is known by now (decisions
 * 0123, 0225 and 0500). The Worker marks its page with the move notice on the old address, and
 * `npm run setup:cloudflare -- --old-address off` turns that address off, or `on` brings the same one back.
 */

export interface OldAddress {
  /** The address the site is known by (PUBLIC_ORIGIN) */
  address: string;
  /** The workers.dev address its first phones were installed from */
  old: string;
}

const OLD_ADDRESSES: readonly OldAddress[] = [
  { address: 'https://fluent.barolab.dev', old: 'https://fluent.jfbaro.workers.dev' },
  { address: 'https://staging.fluent.barolab.dev', old: 'https://fluent-staging.jfbaro.workers.dev' }
];

/** The old address of the site known by `publicOrigin`, or null for a site that never had another */
export function oldAddressOf(publicOrigin: string | null | undefined): OldAddress | null {
  return OLD_ADDRESSES.find((entry) => entry.address === publicOrigin) ?? null;
}

/** Whether a request to `origin` reached the site known by `publicOrigin` at its old address */
export const atOldAddress = (origin: string, publicOrigin: string | null | undefined): boolean =>
  oldAddressOf(publicOrigin)?.old === origin;
