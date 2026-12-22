/**
 * Passkeys in the learner app (decision 0534): signing in with one, and the note that this phone has done it, which
 * puts the passkey first the next time. The browser asks for the key only after a tap.
 */
import type { MeResponse } from '@fluent/shared/api';
import { forgetPasskey, signWithPasskey } from '@fluent/shared/passkey';
import { api, ApiFailure } from '../api.ts';
import { readLocal, removeLocal, writeLocal } from '../storage/local-record.ts';

const KEY = 'fluent.passkey';

export const passkeyUsedHere = () => readLocal<boolean>(KEY) === true;

/** Keeps or drops the note. It names no key and no account. */
export function notePasskey(used: boolean): void {
  if (used) writeLocal(KEY, true);
  else removeLocal(KEY);
}

/** Asks for a passkey and exchanges its signed answer for a session. Throws a DOMException when none was used. */
export async function signInWithPasskey(): Promise<MeResponse> {
  const path = '/api/v1/auth/passkey';
  const answer = await signWithPasskey(await api(`${path}/options`, { method: 'POST' }));
  try {
    const me = await api<MeResponse>(path, { body: { answer } });
    notePasskey(true);
    return me;
  } catch (err) {
    if (err instanceof ApiFailure && err.code === 'PASSKEY_UNKNOWN') {
      notePasskey(false);
      forgetPasskey(answer.id);
    }
    throw err;
  }
}
