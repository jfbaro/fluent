/** Sign-in error messages in the interface language, from the Worker's error codes (decision 0014). */
import { ApiFailure } from './api.ts';
import { t } from './i18n.svelte.ts';

/** Seconds between two codes to one address (worker/src/auth.ts, CODE_LIMITS.perAddressMinute) */
export const RESEND_AFTER_S = 60;

export function signInError(err: unknown): string {
  if (!(err instanceof ApiFailure)) return t('errGeneric');
  if (err.status === 0) return t('offlineSignIn');
  if (err.status === 429) {
    const s = err.retryAfter ?? 60;
    return s < 90 ? t('errTooManySeconds', { n: s }) : t('errTooManyMinutes', { n: Math.ceil(s / 60) });
  }
  switch (err.code) {
    case 'HUMAN_CHECK_FAILED':
      return t('errHumanCheck');
    case 'HUMAN_CHECK_UNAVAILABLE':
    case 'EMAIL_UNAVAILABLE':
      return t('errSignInUnavailable');
    case 'INVALID_CODE':
      return t('errWrongCode');
    case 'CODE_EXPIRED':
      return t('errCodeExpired');
    case 'INVALID_EMAIL':
      return t('errInvalidEmail');
    default:
      return t('errGeneric');
  }
}
