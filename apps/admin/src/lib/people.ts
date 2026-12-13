/** Who People lists: everyone, those who joined in the last seven days, or those who are blocked, found by email */
import type { UserView } from '@fluent/shared/api';

export type PeopleFilter = 'all' | 'new' | 'blocked';

const WEEK_MS = 7 * 86_400_000;

export function peopleShown(users: UserView[], query: string, filter: PeopleFilter, now: number): UserView[] {
  const q = query.trim().toLowerCase();
  return users.filter(
    (u) =>
      (!q || u.email.toLowerCase().includes(q)) &&
      (filter === 'all' || (filter === 'blocked' ? u.status === 'blocked' : u.createdAt >= now - WEEK_MS))
  );
}
