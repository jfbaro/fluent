import { describe, expect, it } from 'vitest';
import { repository, stagingProblems } from './release-gate.mjs';

describe('staging before production', () => {
  const commit = 'a'.repeat(40);
  const pass = { commit, releaseId: 'r1', manifestKey: 'releases/manifest.1.json' };
  const serving = (manifestKey, releaseId = 'r2') => ({ releaseId, manifestKey });

  it('needs staging to have passed its check on this very commit, and to serve the release that passed', () => {
    expect(stagingProblems(pass, serving(pass.manifestKey), commit)).toEqual([]);
    expect(stagingProblems(null, serving(pass.manifestKey), commit)).toEqual([
      'staging has not passed a check since it last changed: run npm run deploy -- --staging first'
    ]);
    expect(stagingProblems({ ...pass, commit: 'b'.repeat(40) }, serving(pass.manifestKey), commit)).toEqual([
      'staging last passed its check on bbbbbbb, not aaaaaaa: deploy this commit to staging first'
    ]);
  });

  it('refuses when staging has since put another release live, as a Republish in its admin does', () => {
    expect(stagingProblems(pass, serving('releases/manifest.2.json'), commit)).toEqual([
      'staging serves release r2, not r1, which passed: deploy to staging again'
    ]);
  });
});
describe('the repository GitHub checks', () => {
  it('reads owner and name from an https or ssh remote', () => {
    expect(repository('https://github.com/jfbaro/fluent.git')).toBe('jfbaro/fluent');
    expect(repository('https://github.com/jfbaro/fluent')).toBe('jfbaro/fluent');
    expect(repository('git@github.com:jfbaro/fluent.git\n')).toBe('jfbaro/fluent');
    expect(() => repository('https://example.com/fluent.git')).toThrow('not a GitHub repository');
  });
});
