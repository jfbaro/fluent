/**
 * What People asks the server for (decision 0401): a page of the accounts that match a filter and part of an address.
 */
import type { UsersPage } from '@fluent/shared/api';
import { api } from './api.ts';

/** Everyone, those who joined in the last seven days, or those who are blocked */
export type PeopleFilter = 'all' | 'new' | 'blocked';

/** The request for one page of People; `before` is the `next` of the page before */
export function peoplePath(filter: PeopleFilter, query: string, before?: string): string {
  const params = new URLSearchParams({ filter });
  const q = query.trim();
  if (q) params.set('q', q);
  if (before) params.set('before', before);
  return '/api/v1/admin/users?' + params.toString();
}

/**
 * The next page with someone in it. The server looks through a very long list a part at a time (decision 0573), so a
 * part without a match is not the end of the search. `wanted` says whether the screen still asks for this one.
 */
export async function peoplePage(
  filter: PeopleFilter,
  query: string,
  before: string | undefined,
  wanted: () => boolean
): Promise<UsersPage> {
  let page = await api<UsersPage>(peoplePath(filter, query, before));
  while (!page.users.length && page.next && wanted()) page = await api<UsersPage>(peoplePath(filter, query, page.next));
  return page;
}
