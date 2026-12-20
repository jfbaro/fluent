/** Who People lists (decision 0401): everyone, those who joined in the last seven days, or those who are blocked, found by part of their address on the server */
export type PeopleFilter = 'all' | 'new' | 'blocked';

/** The request for one page of People; `before` is the `next` of the page before */
export function peoplePath(filter: PeopleFilter, query: string, before?: string): string {
  const params = new URLSearchParams({ filter });
  const q = query.trim();
  if (q) params.set('q', q);
  if (before) params.set('before', before);
  return '/api/v1/admin/users?' + params.toString();
}
