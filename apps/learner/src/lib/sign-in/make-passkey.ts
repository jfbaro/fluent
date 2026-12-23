/** Making a passkey for the signed-in account (decisions 0534, 0537), from Settings or from the question after a sign-in */
import type { PasskeyList } from '@fluent/shared/api';
import { createPasskey, notePasskey, passkeyRepeated } from '@fluent/shared/passkey';
import { api, ApiFailure } from '../api.ts';
import { t } from '../i18n/i18n.svelte.ts';
import { appleUnlock } from '../platform/apple-unlock.ts';

export const PASSKEYS_PATH = '/api/v1/passkeys';

/** This phone already holds a key of this account: made here before, or brought by the person's password manager */
export function passkeyHeld(err: unknown): boolean {
  return passkeyRepeated(err) || (err instanceof ApiFailure && err.code === 'PASSKEY_EXISTS');
}

/**
 * Asks the phone for a key, keeps its public half with the account and returns the account's keys. Sign in offers a
 * passkey here from then on, also when the phone refuses because it already holds one.
 */
export async function makePasskey(): Promise<PasskeyList> {
  try {
    const answer = await createPasskey(await api(`${PASSKEYS_PATH}/options`, { method: 'POST' }));
    const list = await api<PasskeyList>(PASSKEYS_PATH, { body: { answer } });
    notePasskey('learner', true);
    return list;
  } catch (err) {
    if (passkeyHeld(err)) notePasskey('learner', true);
    throw err;
  }
}

/**
 * What to call it: Face ID or Touch ID on an iPhone, and elsewhere a passkey, or the locks the person knows it by where
 * they have not met the word yet
 */
export function passkeyName(other: 'aPasskey' | 'phoneLock' = 'aPasskey'): string {
  return appleUnlock() ?? t(other);
}
