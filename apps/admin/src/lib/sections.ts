/** The admin's sections, in the order of its navigation; the address keeps the open one after #, as in /admin/#users */

import { invitations as text } from './invitation-copy.ts';
export type Section =
  'invitations' | 'overview' | 'usage' | 'health' | 'users' | 'submissions' | 'catalog' | 'releases';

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

/** The section an address fragment names, Overview for anything else */
export function sectionOf(hash: string, phone = false): Section {
  if (phone && !hash) return 'invitations';
  const id = hash.replace(/^#/, '');
  return SECTIONS.find((s) => s.id === id)?.id ?? 'overview';
}

/** The browser tab's title for a section, so history and tabs name the page */
export function sectionTitle(id: Section): string {
  const label = SECTIONS.find((s) => s.id === id)?.label ?? 'Overview';
  return `${label} · Fluent Admin`;
}
