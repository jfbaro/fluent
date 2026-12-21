/**
 * The free workers.dev address each site was first installed from, beside the address it is known by now (decisions
 * 0123, 0225 and 0500). A phone keeps an installed Fluent under the address it came from, so the old address goes on
 * serving until no browser has used it for `quietDays`. The Worker marks its page with the move notice and notes the
 * last day a browser used it; `npm run setup:cloudflare -- --old-address off` turns it off only after those days, and
 * `--old-address on` brings the same address back.
 */
import { DAY_MS, utcDay } from './time.ts';

export type SiteName = 'production' | 'staging';

export interface OldAddress {
  site: SiteName;
  /** The address the site is known by (PUBLIC_ORIGIN) */
  address: string;
  /** The workers.dev address its first phones were installed from */
  old: string;
  /** Days with no browser at the old address before it may be turned off */
  quietDays: number;
}

/**
 * Staging goes first, after a week with the owner's test phones moved; production after a month in which no browser
 * opened the old address (decision 0500).
 */
const OLD_ADDRESSES: readonly OldAddress[] = [
  {
    site: 'production',
    address: 'https://fluent.barolab.dev',
    old: 'https://fluent.jfbaro.workers.dev',
    quietDays: 30
  },
  {
    site: 'staging',
    address: 'https://staging.fluent.barolab.dev',
    old: 'https://fluent-staging.jfbaro.workers.dev',
    quietDays: 7
  }
];

/** The old address of the site known by `publicOrigin`, or null for a site that never had another */
export function oldAddressOf(publicOrigin: string | null | undefined): OldAddress | null {
  return OLD_ADDRESSES.find((entry) => entry.address === publicOrigin) ?? null;
}

/** Whether a request to `origin` reached the site known by `publicOrigin` at its old address */
export const atOldAddress = (origin: string, publicOrigin: string | null | undefined): boolean =>
  oldAddressOf(publicOrigin)?.old === origin;

/**
 * The app_settings key holding the last UTC day (YYYY-MM-DD) a browser used the old address. The Worker writes the day
 * it starts watching when there is none, so the quiet days never count from before it could see a phone.
 */
export const OLD_ADDRESS_LAST_USE = 'oldAddressLastUse';

/** The first UTC day the old address may be turned off: after `quietDays` whole days with no browser on it */
export function offAllowedFrom(lastUse: string, quietDays: number): string {
  return utcDay(Date.parse(lastUse) + (quietDays + 1) * DAY_MS);
}
