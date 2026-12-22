/** Sign-in error messages in the interface language, from the Worker's error codes (decision 0014). */
import { ApiFailure } from '../api.ts';
import { t } from '../i18n/i18n.svelte.ts';

/** Seconds between two codes to one address (worker/src/sign-in/auth.ts, CODE_LIMITS.perAddressMinute) */
export const RESEND_AFTER_S = 60;

/** The Resend label while it waits: seconds for a short wait, minutes for a long one */
export function resendLabel(seconds: number): string {
  return seconds > 90 ? t('resendInMinutes', { n: Math.ceil(seconds / 60) }) : t('resendIn', { n: seconds });
}

/** True when the Worker refused the address itself: only then is the email field marked wrong (decision 0188) */
export function addressRefused(err: unknown): boolean {
  return err instanceof ApiFailure && err.code === 'INVALID_EMAIL';
}

export function signInError(err: unknown): string {
  if (!(err instanceof ApiFailure)) return t('errGeneric');
  if (err.status === 0) return t('offlineSignIn');
  if (err.code === 'SIGN_UP_PACED') return t('signUpPaced');
  if (err.code === 'GOOGLE_LIMITED') return t('googleBusy');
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
    case 'PASSKEY_UNKNOWN':
      return t('passkeyGone');
    case 'PASSKEY_OTHER_APP':
      return t('passkeyOtherApp');
    case 'PASSKEY_BLOCKED':
    case 'GOOGLE_BLOCKED':
      return t('errGoogleBlocked');
    case 'GOOGLE_FAILED':
    case 'GOOGLE_EXPIRED':
      return t('errGoogleFailed');
    default:
      return t('errGeneric');
  }
}
