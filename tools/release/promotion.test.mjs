import { describe, expect, it } from 'vitest';
import { GITHUB_TOKEN_PAGE } from './promotion.mjs';

describe('the GitHub token page npm run setup:promote opens', () => {
  it('fills in a short name, the owner, a year and Actions write, and asks for nothing more', () => {
    const page = new URL(GITHUB_TOKEN_PAGE);
    expect(`${page.origin}${page.pathname}`).toBe('https://github.com/settings/personal-access-tokens/new');
    const asked = Object.fromEntries(page.searchParams);
    expect(asked.name.length).toBeLessThanOrEqual(40);
    expect(asked.target_name).toBe('jfbaro');
    expect(Number(asked.expires_in)).toBeLessThanOrEqual(366);
    const permissions = Object.keys(asked).filter(
      (key) => !['name', 'description', 'target_name', 'expires_in'].includes(key)
    );
    expect(permissions).toEqual(['actions']);
    expect(asked.actions).toBe('write');
  });
});
