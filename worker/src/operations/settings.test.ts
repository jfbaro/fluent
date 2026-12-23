// The owner's choices are read at most once a minute for learners, and at once after the admin changes one (0571)
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Env } from '../env.ts';
import { currentSettings, recentSettings, settingsChanged } from './settings.ts';

const RULES = { initial: 3, days: 20, window: 30, award: 2, cap: 6 };
let rows: Record<string, string>;
let reads: number;
let env: Env;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 23, 12) });
  rows = { signUp: 'open', invitationRules: JSON.stringify(RULES) };
  reads = 0;
  const all = async () => {
    reads++;
    return { results: Object.entries(rows).map(([key, value]) => ({ key, value })) };
  };
  env = { DB: { prepare: () => ({ all }) }, LEARNERS: {} } as unknown as Env;
});
afterEach(() => vi.useRealTimers());

it('keeps them for a minute, also when each request wraps the site’s bindings in a new object', async () => {
  expect(await recentSettings(env)).toEqual({ signUp: 'open', invitationRules: RULES, diagnostics: true });
  rows.diagnostics = 'off';
  vi.advanceTimersByTime(59_000);
  expect((await recentSettings({ ...env })).diagnostics).toBe(true);
  expect(reads).toBe(1);
  vi.advanceTimersByTime(1_000);
  expect((await recentSettings(env)).diagnostics).toBe(false);
  expect(reads).toBe(2);
});

it('never answers one site with the choices of another', async () => {
  await recentSettings(env);
  rows = { ...rows, signUp: 'invitations' };
  expect((await recentSettings({ ...env, LEARNERS: {} as Env['LEARNERS'] })).signUp).toBe('invitations');
  expect((await recentSettings(env)).signUp).toBe('open');
});

it('gives the admin what D1 holds now, and learners too once the admin changed something', async () => {
  await recentSettings(env);
  rows.signUp = 'paused';
  expect((await currentSettings(env)).signUp).toBe('paused');
  expect((await recentSettings(env)).signUp).toBe('open');
  settingsChanged(env);
  expect((await recentSettings(env)).signUp).toBe('paused');
});

it('reads an unknown or missing sign-up choice as the sign-in screen does', async () => {
  delete rows.signUp;
  expect((await currentSettings(env)).signUp).toBe('open');
  rows.signUp = 'invite';
  expect((await currentSettings(env)).signUp).toBe('paused');
});
