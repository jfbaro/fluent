import { describe, expect, it } from 'vitest';
import { isUnderWay } from '@fluent/shared/api';
import { confirmQuestion, runSentence } from './promotion.ts';

const commit = '625faa5' + '0'.repeat(33);
const at = Date.UTC(2026, 11, 14, 1, 2);
const run = (state: 'waiting' | 'running' | 'published' | 'failed') => ({
  state,
  commit,
  startedAt: at,
  url: 'https://github.com/jfbaro/fluent/actions/runs/1'
});

describe('Publish to production in staging admin', () => {
  it('says where the latest publish stands, with its commit and when it started in UTC', () => {
    expect(runSentence(run('waiting'))).toMatch(
      /^Waiting for GitHub to start publishing 625faa5, asked .*01:02.*UTC\.$/
    );
    expect(runSentence(run('running'))).toMatch(/^Publishing 625faa5 to production, started .*UTC\. It takes about/);
    expect(runSentence(run('published'))).toMatch(/^The last publish to production 625faa5, started .*, finished\.$/);
    expect(runSentence(run('failed'))).toMatch(/, did not finish\.$/);
    expect(runSentence({ ...run('running'), commit: null })).toMatch(/^Publishing to production, started/);
  });

  it('keeps asking only while a publish waits or runs', () => {
    expect(isUnderWay(run('waiting'))).toBe(true);
    expect(isUnderWay(run('running'))).toBe(true);
    expect(isUnderWay(run('published'))).toBe(false);
    expect(isUnderWay(run('failed'))).toBe(false);
    expect(isUnderWay(null)).toBe(false);
  });

  it('asks before publishing, naming the exact release and commit production gets', () => {
    const question = confirmQuestion({ commit, releaseId: '9072f32ccaf70758' });
    expect(question.split('\n\n')[0]).toBe('Publish to production?');
    expect(question).toContain('release 9072f32ccaf70758 from commit 625faa5, exactly as staging serves it now');
    expect(question).toContain('at their next launch');
  });
});
