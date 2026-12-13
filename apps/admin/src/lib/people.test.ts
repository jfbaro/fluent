import { describe, expect, it } from 'vitest';
import type { UserView } from '@fluent/shared/api';
import { peopleShown } from './people.ts';

const NOW = Date.UTC(2026, 11, 13);
const person = (email: string, daysAgo: number, status: UserView['status'] = 'active'): UserView => ({
  id: email,
  email,
  role: 'learner',
  status,
  country: null,
  createdAt: NOW - daysAgo * 86_400_000,
  lastSeenAt: null
});

describe('People', () => {
  const users = [
    person('ana@example.com', 2),
    person('bruno@example.com', 20),
    person('carla@example.com', 30, 'blocked')
  ];

  it('finds people by part of their address, in any case', () => {
    expect(peopleShown(users, ' BRUNO ', 'all', NOW).map((u) => u.email)).toEqual(['bruno@example.com']);
  });

  it('shows those who joined this week, or those who are blocked', () => {
    expect(peopleShown(users, '', 'new', NOW).map((u) => u.email)).toEqual(['ana@example.com']);
    expect(peopleShown(users, '', 'blocked', NOW).map((u) => u.email)).toEqual(['carla@example.com']);
    expect(peopleShown(users, '', 'all', NOW)).toHaveLength(3);
  });
});
