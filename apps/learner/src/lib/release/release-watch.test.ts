import { describe, expect, it, vi } from 'vitest';
import { NEW_SESSION_AFTER_MS, startsNewSession } from '../usage/session.ts';

vi.mock('./sw-client.svelte.ts', () => ({ sw: {} }));
const { opensReadyRelease } = await import('./release-watch.ts');

describe('coming back to Fluent', () => {
  it('starts a new session after five minutes away, not before', () => {
    expect(startsNewSession(NEW_SESSION_AFTER_MS - 1)).toBe(false);
    expect(startsNewSession(NEW_SESSION_AFTER_MS)).toBe(true);
    expect(startsNewSession(0)).toBe(false);
  });

  it('opens a ready release on the study card after a new session’s time away', () => {
    expect(opensReadyRelease(NEW_SESSION_AFTER_MS, true, 'study')).toBe(true);
  });

  it('leaves the release for later when nothing is ready, after a short time away, or on another screen', () => {
    expect(opensReadyRelease(NEW_SESSION_AFTER_MS, false, 'study')).toBe(false);
    expect(opensReadyRelease(NEW_SESSION_AFTER_MS - 1, true, 'study')).toBe(false);
    for (const screen of ['add', 'listen', 'listen-player', 'library', 'settings', 'sign-in'] as const)
      expect(opensReadyRelease(NEW_SESSION_AFTER_MS, true, screen), screen).toBe(false);
  });
});
