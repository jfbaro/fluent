/** The admin's sections, in the order of its navigation; the address keeps the open one after #, as in /admin/#users */

import { invitations as text } from './invitation-copy.ts';
import { wording } from './wording.ts';

export type Section =
  'invitations' | 'overview' | 'usage' | 'health' | 'users' | 'submissions' | 'catalog' | 'releases' | 'passkeys';

export const SECTIONS: { id: Section; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'invitations', label: text.title },
  { id: 'usage', label: 'Usage' },
  { id: 'health', label: 'Health' },
  { id: 'users', label: 'People' },
  { id: 'submissions', label: 'Submissions' },
  { id: 'catalog', label: 'Catalog' },
  { id: 'releases', label: 'Releases' }
];

/** The administrator's own passkeys (decision 0535), last in the navigation where the site and the browser take them */
export const PASSKEYS: { id: Section; label: string } = { id: 'passkeys', label: wording.passkeys.title };

const named = (id: string) => [...SECTIONS, PASSKEYS].find((s) => s.id === id);

/** The section an address fragment names, Overview for anything else */
export function sectionOf(hash: string, phone = false): Section {
  if (phone && !hash) return 'invitations';
  return named(hash.replace(/^#/, ''))?.id ?? 'overview';
}

/** The browser tab's title for a section, so history and tabs name the page */
export function sectionTitle(id: Section): string {
  return `${named(id)?.label ?? 'Overview'} · Fluent Admin`;
}
