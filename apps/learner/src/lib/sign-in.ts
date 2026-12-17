/** Sign-in error messages in the interface language, from the Worker's error codes (decision 0014). */
import { ApiFailure } from './api.ts';
import { t } from './i18n.svelte.ts';

/** Seconds between two codes to one address (worker/src/auth.ts, CODE_LIMITS.perAddressMinute) */
export const RESEND_AFTER_S = 60;

/** The Resend label while it waits: seconds for a short wait, minutes for a long one */
export function resendLabel(seconds: number): string {
  return seconds > 90 ? t('resendInMinutes', { n: Math.ceil(seconds / 60) }) : t('resendIn', { n: seconds });
}

/** Error codes of a sign-in refused because the admin paused sign-up and this person has no account (decision 0045) */
const SIGN_UP_PAUSED = new Set(['SIGN_UP_PAUSED', 'GOOGLE_SIGN_UP_CLOSED']);

/** True when the Worker refused to create an account because sign-up is paused; Sign in then says why */
export function signUpPaused(err: unknown): boolean {
  return err instanceof ApiFailure && SIGN_UP_PAUSED.has(err.code);
}

/** True when the Worker refused the address itself: only then is the email field marked wrong (decision 0188) */
export function addressRefused(err: unknown): boolean {
  return err instanceof ApiFailure && err.code === 'INVALID_EMAIL';
}

/** True when the person closed Google's page without choosing an account: not a failure (decision 0188) */
export function googleCancelled(err: unknown): boolean {
  return err instanceof ApiFailure && err.code === 'GOOGLE_CANCELLED';
}

export function signInError(err: unknown): string {
  if (!(err instanceof ApiFailure)) return t('errGeneric');
  if (err.status === 0) return t('offlineSignIn');
  if (err.status === 429 && err.code !== 'BROWSER_LIMIT') {
    const s = err.retryAfter ?? 60;
    return s < 90 ? t('errTooManySeconds', { n: s }) : t('errTooManyMinutes', { n: Math.ceil(s / 60) });
  }
  switch (err.code) {
    case 'BROWSER_LIMIT':
      return t('errBrowserLimit', { n: Math.max(1, Math.ceil((err.retryAfter ?? 900) / 60)) });
    case 'HUMAN_CHECK_FAILED':
      return t('errHumanCheck');
    case 'HUMAN_CHECK_UNAVAILABLE':
    case 'EMAIL_UNAVAILABLE':
      return t('errSignInUnavailable');
    case 'EMAIL_QUOTA_REACHED':
      return t('errEmailCodesUsedUp');
    case 'INVALID_CODE':
      return t('errWrongCode');
    case 'CODE_EXPIRED':
      return t('errCodeExpired');
    case 'INVALID_EMAIL':
      return t('errInvalidEmail');
    case 'GOOGLE_CANCELLED':
      return t('errGoogleCancelled');
    case 'GOOGLE_UNVERIFIED':
      return t('errGoogleUnverified');
    case 'GOOGLE_BLOCKED':
      return t('errGoogleBlocked');
    case 'GOOGLE_FAILED':
    case 'GOOGLE_EXPIRED':
      return t('errGoogleFailed');
    default:
      return t('errGeneric');
  }
}
