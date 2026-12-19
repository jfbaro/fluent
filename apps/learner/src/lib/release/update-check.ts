/**
 * What Check for updates in Settings › About Fluent says (decision 0106). It never says Fluent is up to date while a
 * newer release waits: a phone that cannot take it says why (a sign-in, or room on the phone), instead of staying
 * behind in silence (R109).
 */
import type { StringKey } from '../i18n/strings.ts';
import type { SwStatus } from './sw-protocol.ts';

export function updateCheckAnswer(status: SwStatus | null): StringKey {
  if (!status) return 'updateCheckFailed';
  if (status.updateReady) return 'updateReady';
  switch (status.updateWaitsFor) {
    case 'sign-in':
      return 'updateNeedsSignIn';
    case 'space':
      return 'updateNeedsSpace';
    case 'download':
      return 'updateDownloading';
    default:
      return 'upToDate';
  }
}
