import { describe, expect, it } from 'vitest';
import { resendKey, senderProblem } from './resend-setup.mjs';

describe('setting up Resend for sign-in codes', () => {
  it('reads the API key from its file, trimmed, and refuses anything that is not one key', () => {
    expect(resendKey('/k', () => 're_AbC123_xyz789\n')).toBe('re_AbC123_xyz789');
    expect(() => resendKey('/k', () => 'sk_live_123456789')).toThrow('does not hold a Resend API key');
    expect(() => resendKey('/k', () => 're_one\nre_two')).toThrow('does not hold a Resend API key');
    expect(() =>
      resendKey('/missing', () => {
        throw new Error('ENOENT');
      })
    ).toThrow('No Resend API key at /missing');
  });

  it('sends from an address on a verified domain, never from Resend’s test address', () => {
    expect(senderProblem('login@fluent.example.dev')).toBeNull();
    expect(senderProblem('onboarding@resend.dev')).toMatch(/only to the Resend account's own inbox/);
    expect(senderProblem('Fluent <login@fluent.example.dev>')).toMatch(/not a plain email address/);
    expect(senderProblem('login@')).toMatch(/not a plain email address/);
  });
});
