/** Check the document language and the independent invitation messages (0229). */
import { afterEach, expect, it, vi } from 'vitest';
import { INTERFACE_LANGUAGES } from '@fluent/shared/api';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([
  ['en', 'Reload', 'New accounts', 'Invitations'],
  ['pt-BR', 'Recarregar', 'Novas contas', 'Convites'],
  ['es', 'Recargar', 'Cuentas nuevas', 'Invitaciones'],
  ['fr', 'Recharger', 'Nouveaux comptes', 'Invitations']
])('selects labels for a document in %s and keeps all invitation languages', async (language, reload, pace, title) => {
  vi.stubEnv('ADMIN_LANGUAGE', language);
  const { wording } = await import('./wording.ts');
  const { issues } = await import('./strings.ts');
  const { invitations, messages } = await import('./invitation-copy.ts');
  expect([wording.reload, issues.pace, invitations.title]).toEqual([reload, pace, title]);
  expect(Object.keys(messages)).toEqual(INTERFACE_LANGUAGES);
});
