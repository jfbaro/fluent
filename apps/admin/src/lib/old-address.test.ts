import { describe, expect, it } from 'vitest';
import type { OldAddressView } from '@fluent/shared/api';
import { commandWords, oldAddressFacts } from './old-address.ts';

const view = (change: Partial<OldAddressView> = {}): OldAddressView => ({
  address: 'https://fluent.jfbaro.workers.dev',
  off: false,
  lastUse: '2027-01-01',
  quietDays: 30,
  command: 'npm run setup:cloudflare -- --old-address off',
  ...change
});
const values = (facts: ReturnType<typeof oldAddressFacts>) =>
  Object.fromEntries(facts.map((f) => [f.label, f.meta ? `${f.value} | ${f.meta}` : f.value]));

describe('the old address on Releases (0500)', () => {
  it('says how many quiet days have passed and from when it may go off', () => {
    const facts = values(oldAddressFacts(view(), '2027-01-11'));
    expect(facts['Address']).toBe('fluent.jfbaro.workers.dev');
    expect(facts['State']).toBe('On');
    expect(facts['Quiet since']).toMatch(/2027.*\| 9\u00a0days of 30 without a browser$/);
    expect(facts['May be turned off']).toMatch(/^From .*2027/);
  });

  it('says now once the quiet days are over, and never counts past them', () => {
    const facts = values(oldAddressFacts(view(), '2027-03-01'));
    expect(facts['May be turned off']).toBe('Now');
    expect(facts['Quiet since']).toMatch(/\| 30\u00a0days of 30/);
  });

  it('says only that it is off once it is', () => {
    const facts = values(oldAddressFacts(view({ off: true }), '2027-03-01'));
    expect(facts['State']).toBe('Off');
    expect(facts['May be turned off']).toBeUndefined();
  });

  it('breaks the address only after a dot, and the command only between words', () => {
    expect(oldAddressFacts(view(), '2027-01-11')[0]!.host).toEqual(['fluent.', 'jfbaro.', 'workers.', 'dev']);
    expect(commandWords('npm run setup:cloudflare -- --old-address off')).toEqual([
      'npm',
      'run',
      'setup:cloudflare',
      '--',
      '--old-address',
      'off'
    ]);
  });

  it('says when the watch has not started', () => {
    expect(values(oldAddressFacts(view({ lastUse: null }), '2027-01-11'))['Quiet since']).toMatch(/^Not watched yet/);
  });
});
