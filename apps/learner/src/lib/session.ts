/**
 * When coming back to Fluent counts as a new session. Usage statistics start a new session then (decision 0011), and a
 * release that is ready opens then, as it would at a launch (decision 0055).
 */

import { MINUTE_MS } from '@fluent/shared/time';
/** Time away after which coming back starts a new session */
export const NEW_SESSION_AFTER_MS = 5 * MINUTE_MS;

export function startsNewSession(awayMs: number): boolean {
  return awayMs >= NEW_SESSION_AFTER_MS;
}
