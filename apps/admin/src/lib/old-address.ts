/**
 * Admin › Releases: the site's old workers.dev address, how long no browser has used it, and from when it may be turned
 * off (decision 0500). The Worker notes the last day a browser used it; the setup command refuses before the quiet days
 * are over, so this only tells the owner when to run it.
 */
import type { OldAddressView } from '@fluent/shared/api';
import { offAllowedFrom } from '@fluent/shared/old-address';
import { DAY_MS } from '@fluent/shared/time';
import { formatDay, plural } from './format.ts';

export interface OldAddressFact {
  label: string;
  value: string;
  meta?: string;
  /** A host name to show as code, in pieces that may each end a line: after a dot, never inside a name */
  host?: string[];
}

const dayOf = (day: string) => formatDay(Date.parse(`${day}T00:00:00Z`));

/** The facts to list, for today's UTC day (YYYY-MM-DD) */
export function oldAddressFacts(view: OldAddressView, today: string): OldAddressFact[] {
  const host = view.address.replace(/^https:\/\//, '');
  const facts: OldAddressFact[] = [
    { label: 'Address', value: host, host: host.split(/(?<=\.)/) },
    { label: 'State', value: view.off ? 'Off' : 'On' }
  ];
  if (!view.lastUse) {
    facts.push({ label: 'Quiet since', value: 'Not watched yet', meta: 'The count starts within ten minutes.' });
    return facts;
  }
  const quiet = Math.max(0, Math.round((Date.parse(today) - Date.parse(view.lastUse)) / DAY_MS) - 1);
  facts.push({
    label: 'Quiet since',
    value: dayOf(view.lastUse),
    meta: `${plural(Math.min(quiet, view.quietDays), 'day', 'days')} of ${view.quietDays} without a browser`
  });
  if (!view.off) {
    const from = offAllowedFrom(view.lastUse, view.quietDays);
    facts.push({ label: 'May be turned off', value: today >= from ? 'Now' : `From ${dayOf(from)}` });
  }
  return facts;
}

/** A command in pieces that may each end a line: between its words, never inside one */
export const commandWords = (command: string): string[] => command.split(' ');
