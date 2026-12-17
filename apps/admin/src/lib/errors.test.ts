import { describe, expect, it } from 'vitest';
import { errorMessage, unansweredCode } from './errors.ts';

describe('error messages', () => {
  it('never shows a bare code such as NOT_FOUND, even when the server sent only the code', () => {
    for (const [status, code] of [
      [404, 'NOT_FOUND'],
      [400, 'INVALID_REQUEST'],
      [409, 'SOMETHING_NEW'],
      [500, 'HTTP'],
      [503, 'HTTP']
    ] as const) {
      const shown = errorMessage(status, code, code);
      expect(shown).not.toMatch(/[A-Z]{2,}_|\bHTTP\b|^[A-Z_]+$/);
      expect(shown).toMatch(/\.$/);
    }
    expect(errorMessage(404, 'HTTP', 'HTTP 404')).not.toContain('HTTP');
  });

  it('keeps the sentence the server wrote', () => {
    expect(errorMessage(409, 'SELF_LOCKOUT', 'You cannot remove your own administrator access.')).toBe(
      'You cannot remove your own administrator access.'
    );
  });

  it('says what a code means where it can, and what to do otherwise', () => {
    expect(errorMessage(404, 'GOOGLE_OFF')).toBe('Google sign-in is not set up on this server yet.');
    expect(errorMessage(0, 'OFFLINE')).toBe('You are offline. The admin needs a connection.');
    expect(errorMessage(502, 'HTTP')).toBe('The server had a problem. Try again in a moment.');
    expect(errorMessage(401, 'SOMETHING_ELSE')).toBe('Your session has ended. Sign in again.');
  });

  it('tells an offline device from a server that did not answer, and never calls an unanswered change offline', () => {
    expect(unansweredCode(false, false)).toBe('OFFLINE');
    expect(unansweredCode(false, true)).toBe('NO_RESPONSE');
    expect(unansweredCode(true, true)).toBe('UNCONFIRMED');
    expect(unansweredCode(true, false)).toBe('UNCONFIRMED');
    expect(errorMessage(0, 'NO_RESPONSE')).toBe('The server did not answer. Check the connection and try again.');
    expect(errorMessage(0, 'UNCONFIRMED')).toBe(
      'We could not confirm the change. Reload to check it before trying again.'
    );
  });
});
