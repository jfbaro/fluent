/**
 * Keeps this phone's sign-in alive and says when it has ended (decision 0106). Study never needs the network, so a
 * phone whose session ended (180 days unused, signed out everywhere, blocked, or a cookie the browser dropped) went on
 * studying and silently stopped taking new releases and recordings: the Worker refuses them without a session (R108).
 * Once a day, after the first card and only online, the app asks the Worker who is signed in. The answer renews the
 * session and its cookie for another 180 days, or says the session has ended, and All done then offers Sign in.
 */
import type { MeResponse } from '@fluent/shared/api';
import { ApiFailure, api } from '../api.ts';
import { DAY_MS } from '@fluent/shared/time';

/** How often a phone online confirms its sign-in */
export const SIGN_IN_CHECK_INTERVAL_MS = DAY_MS;
/** When this account's sign-in was last confirmed on this phone (epoch ms), in the account's meta store */
export const SIGN_IN_CHECKED_KEY = 'signInCheckedAt';

export type SignInCheck = 'signed-in' | 'ended' | 'unknown';

/** Whether a day has passed since the last confirmed sign-in, or none was ever confirmed */
export function signInCheckDue(checkedAt: number | undefined, now = Date.now()): boolean {
  return !checkedAt || now - checkedAt >= SIGN_IN_CHECK_INTERVAL_MS || checkedAt > now;
}

/**
 * Asks the Worker. Only its own "signed out" answer ends a sign-in: offline, a timeout or a server error say nothing.
 */
export async function confirmSignIn(confirmed?: (account: MeResponse) => void): Promise<SignInCheck> {
  try {
    const account = await api<MeResponse>('/api/v1/me', { timeoutMs: 8000 });
    confirmed?.(account);
    return 'signed-in';
  } catch (err) {
    return err instanceof ApiFailure && err.status === 401 && err.code === 'SIGNED_OUT' ? 'ended' : 'unknown';
  }
}
