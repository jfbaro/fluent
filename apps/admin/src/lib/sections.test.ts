import { describe, expect, it } from 'vitest';
import { sectionOf, sectionTitle } from './sections.ts';

describe('admin sections', () => {
  it('opens the section the address names, and Overview for anything else', () => {
    expect(sectionOf('#users')).toBe('users');
    expect(sectionOf('#health')).toBe('health');
    expect(sectionOf('releases')).toBe('releases');
    expect(sectionOf('')).toBe('overview');
    expect(sectionOf('', true)).toBe('invitations');
    expect(sectionOf('#users', true)).toBe('users');
    expect(sectionOf('#invitations')).toBe('invitations');
    expect(sectionOf('#passkeys')).toBe('passkeys');
    expect(sectionOf('#nonsense')).toBe('overview');
  });

  it('names the open section in the browser tab', () => {
    expect(sectionTitle('users')).toBe('People · Fluent Admin');
    expect(sectionTitle('overview')).toBe('Overview · Fluent Admin');
  });
});
