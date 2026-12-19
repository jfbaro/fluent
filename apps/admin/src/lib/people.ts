/** Who People lists: everyone, those who joined in the last seven days, or those who are blocked, found by email */
import type { UserView } from '@fluent/shared/api';
import { DAY_MS } from '@fluent/shared/time';

export type PeopleFilter = 'all' | 'new' | 'blocked';

const WEEK_MS = 7 * DAY_MS;

export function peopleShown(users: UserView[], query: string, filter: PeopleFilter, now: number): UserView[] {
  const q = query.trim().toLowerCase();
  return users.filter(
    (u) =>
      (!q || u.email.toLowerCase().includes(q)) &&
      (filter === 'all' || (filter === 'blocked' ? u.status === 'blocked' : u.createdAt >= now - WEEK_MS))
  );
}
