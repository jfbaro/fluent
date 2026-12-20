import { describe, expect, it } from 'vitest';
import type { SecurityReport } from '@fluent/shared/api';
import { formatDate } from '../format.ts';
import { signUpChange, signUpSummary } from './sign-ups.ts';

const report = (over: Partial<SecurityReport>): SecurityReport => ({
  signUp: 'open',
  signUpInForce: 'open',
  signUpChangedAt: null,
  signUpChangedBy: null,
  dailyCap: 250,
  newAddressCodesToday: 0,
  humanCheck: true,
  google: true,
  delivery: 'email',
  days: [],
  ...over
});

describe('the sign-up switch on Overview', () => {
  it('says who can join in each position', () => {
    expect(signUpSummary(report({}))).toBe(
      'Anyone can create an account with Google or a code sent to their address. Block someone under People.'
    );
    expect(signUpSummary(report({ google: false }))).toMatch(/^Anyone can create an account with a code/);
    expect(signUpSummary(report({ signUpInForce: 'invite', delivery: 'admin-relay' }))).toMatch(
      /^Anyone can create an account with Google\. Email codes are relayed/
    );
    expect(signUpSummary(report({ signUp: 'paused', signUpInForce: 'invite' }))).toMatch(/^New people are told/);
  });

  it('says when the switch last changed, and by whom when that is known', () => {
    const at = Date.UTC(2026, 11, 12, 23, 26);
    expect(signUpChange(report({ signUp: 'paused', signUpChangedAt: at, signUpChangedBy: 'owner@example.com' }))).toBe(
      `Paused ${formatDate(at)} by owner@example.com.`
    );
    expect(signUpChange(report({ signUpChangedAt: at }))).toBe(`Opened ${formatDate(at)}.`);
  });
});
