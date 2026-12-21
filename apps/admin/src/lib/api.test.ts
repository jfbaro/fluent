/** A section change and leaving the admin have different effects on a reply (0460). */
import { afterEach, expect, it, vi } from 'vitest';
import { api, discardPendingReplies, PreviousWorkspace } from './api.ts';
import { openScreen } from './screen.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([200, 401, 503])('leaves a late %i reply with its original workspace', async (status) => {
  vi.stubGlobal('fetch', async () => Response.json({}, { status }));
  const pending = api('/api/v1/admin/users', { method: 'POST' });
  discardPendingReplies();
  await expect(pending).rejects.toBeInstanceOf(PreviousWorkspace);
});

it('still reports a change made in another section of the same workspace', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ saved: true }));
  const pending = api('/api/v1/admin/settings', { method: 'PATCH' });
  openScreen();
  await expect(pending).resolves.toEqual({ saved: true });
});
