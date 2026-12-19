/**
 * Reads a refused sign-in: closed Google page or paused sign-up, which the screens explain instead of an error.
 */
import { ApiFailure } from '../api.ts';

/** Error codes of a sign-in refused because the admin paused sign-up and this person has no account (decision 0045) */
const SIGN_UP_PAUSED = new Set(['SIGN_UP_PAUSED', 'GOOGLE_SIGN_UP_CLOSED']);

/** True when the person closed Google's page without choosing an account: not a failure (decision 0188) */
export function googleCancelled(err: unknown): boolean {
  return err instanceof ApiFailure && err.code === 'GOOGLE_CANCELLED';
}

/** True when the Worker refused to create an account because sign-up is paused; Sign in then says why */
export function signUpPaused(err: unknown): boolean {
  return err instanceof ApiFailure && SIGN_UP_PAUSED.has(err.code);
}
