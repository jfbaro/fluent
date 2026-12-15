/**
 * What the admin says when a request fails (decision 0078). The server's own sentence when it sent one; otherwise
 * a plain sentence for its code or status. A code such as NOT_FOUND is for logs and tests, never for the screen (R75).
 */

/** Sentences for the codes the Worker sends without one of its own */
const MESSAGES: Record<string, string> = {
  OFFLINE: 'You are offline. The admin needs a connection.',
  NO_RESPONSE: 'The server did not answer. Check the connection and try again.',
  UNCONFIRMED: 'We could not confirm the change. Reload to check it before trying again.',
  NOT_FOUND: 'The server does not have that. Reload the page and try again.',
  GOOGLE_OFF: 'Google sign-in is not set up on this server yet.',
  UNAUTHORIZED: 'Your session has ended. Sign in again.',
  ALREADY_RESOLVED: 'Someone already decided on this submission. Reload the page to see it.',
  RELEASE_INCOMPLETE: 'That release is missing files on the server, so it cannot go live.',
  INVALID_STATUS: 'The server did not take that change. Reload the page and try again.',
  INVALID_REQUEST: 'The server did not take that request. Reload the page and try again.',
  INVALID_JSON: 'The server did not take that request. Reload the page and try again.',
  INVALID_PAYLOAD: 'The server did not take that request. Reload the page and try again.',
  BODY_TOO_LARGE: 'That is too much to send at once.',
  METHOD_NOT_ALLOWED: 'The server does not do that here. Reload the page and try again.'
};

/**
 * The code for a request that got no answer at all. A change may still have been made on the server, so it never
 * reads as plain "offline": the person checks before repeating it (design audit D08). A read, or a request that is
 * safe to repeat such as asking for a sign-in code, says whether this device is offline or the server stayed silent.
 */
export function unansweredCode(change: boolean, online: boolean): 'UNCONFIRMED' | 'OFFLINE' | 'NO_RESPONSE' {
  if (change) return 'UNCONFIRMED';
  return online ? 'NO_RESPONSE' : 'OFFLINE';
}

/** A message that is only a code: capitals, digits and underscores, as the Worker writes codes */
const isCode = (text: string) => /^[A-Z][A-Z0-9_]*$/.test(text) || /^HTTP \d+$/.test(text);

/** The sentence to show for a failed request */
export function errorMessage(status: number, code: string, message?: string): string {
  if (message && message !== code && !isCode(message)) return message;
  const known = MESSAGES[code];
  if (known) return known;
  if (status >= 500) return 'The server had a problem. Try again in a moment.';
  if (status === 401) return MESSAGES.UNAUTHORIZED!;
  if (status === 403) return 'This account may not do that.';
  if (status === 429) return 'Too many requests. Try again in a minute.';
  return 'That did not work. Reload the page and try again.';
}
