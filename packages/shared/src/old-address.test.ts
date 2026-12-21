import { describe, expect, it } from 'vitest';
import { atOldAddress, offAllowedFrom, oldAddressOf } from './old-address.ts';

describe('the old workers.dev addresses (0123, 0225, 0500)', () => {
  it('belong to the site known by the new address, each to its own', () => {
    expect(oldAddressOf('https://fluent.barolab.dev')).toMatchObject({
      site: 'production',
      old: 'https://fluent.jfbaro.workers.dev',
      quietDays: 30
    });
    expect(oldAddressOf('https://staging.fluent.barolab.dev')).toMatchObject({ site: 'staging', quietDays: 7 });
    for (const none of [null, undefined, '', 'https://fluent.example.dev']) expect(oldAddressOf(none)).toBeNull();
  });

  it('match only the old address of the same site', () => {
    expect(atOldAddress('https://fluent.jfbaro.workers.dev', 'https://fluent.barolab.dev')).toBe(true);
    expect(atOldAddress('https://fluent.jfbaro.workers.dev', 'https://staging.fluent.barolab.dev')).toBe(false);
    expect(atOldAddress('https://fluent.barolab.dev', 'https://fluent.barolab.dev')).toBe(false);
    expect(atOldAddress('https://fluent.jfbaro.workers.dev', null)).toBe(false);
  });

  it('may go off the day after the quiet days, whole UTC days with no browser', () => {
    expect(offAllowedFrom('2027-01-01', 7)).toBe('2027-01-09');
    expect(offAllowedFrom('2027-01-31', 30)).toBe('2027-03-03');
  });
});
