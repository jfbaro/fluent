import { describe, expect, it } from 'vitest';
import { GITHUB_TOKEN_PAGE, environmentProblems, environmentSettings } from './promotion.mjs';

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

describe('the approval GitHub asks for before it publishes to production (decision 0261)', () => {
  it('asks the owner for every run, from main only, and lets no administrator skip it', () => {
    expect(environmentSettings(42)).toEqual({
      wait_timer: 0,
      prevent_self_review: false,
      can_admins_bypass: false,
      reviewers: [{ type: 'User', id: 42 }],
      deployment_branch_policy: { protected_branches: false, custom_branch_policies: true }
    });
  });

  it('is set once GitHub lists the owner as reviewer, main as the only branch and no bypass', () => {
    const set = {
      protection_rules: [{ type: 'required_reviewers', reviewers: [{ type: 'User', reviewer: { id: 42 } }] }],
      deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
      can_admins_bypass: false
    };
    expect(environmentProblems(set, 42)).toEqual([]);
  });

  it('says what is missing: no reviewer, someone else, any branch, administrators may skip', () => {
    const open = { protection_rules: [], deployment_branch_policy: null, can_admins_bypass: true };
    expect(environmentProblems(open, 42)).toEqual([
      'GitHub does not ask jfbaro to approve a run of the production environment',
      'the production environment can be used from any branch, not only main',
      "administrators can skip the production environment's rules"
    ]);
    const other = {
      protection_rules: [{ type: 'required_reviewers', reviewers: [{ type: 'User', reviewer: { id: 7 } }] }],
      deployment_branch_policy: { custom_branch_policies: true },
      can_admins_bypass: false
    };
    expect(environmentProblems(other, 42)).toEqual([
      'GitHub does not ask jfbaro to approve a run of the production environment'
    ]);
  });
});
