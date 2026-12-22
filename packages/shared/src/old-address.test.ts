import { describe, expect, it } from 'vitest';
import { atOldAddress, oldAddressOf } from './old-address.ts';

describe('the old workers.dev addresses (0123, 0225, 0500)', () => {
  it('belong to the site known by the new address, each to its own', () => {
    expect(oldAddressOf('https://fluent.barolab.dev')?.old).toBe('https://fluent.jfbaro.workers.dev');
    expect(oldAddressOf('https://staging.fluent.barolab.dev')?.old).toBe('https://fluent-staging.jfbaro.workers.dev');
    for (const none of [null, undefined, '', 'https://fluent.example.dev']) expect(oldAddressOf(none)).toBeNull();
  });

  it('match only the old address of the same site', () => {
    expect(atOldAddress('https://fluent.jfbaro.workers.dev', 'https://fluent.barolab.dev')).toBe(true);
    expect(atOldAddress('https://fluent.jfbaro.workers.dev', 'https://staging.fluent.barolab.dev')).toBe(false);
    expect(atOldAddress('https://fluent.barolab.dev', 'https://fluent.barolab.dev')).toBe(false);
    expect(atOldAddress('https://fluent.jfbaro.workers.dev', null)).toBe(false);
  });
});
