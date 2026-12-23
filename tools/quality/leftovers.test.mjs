// The searches of npm run consolidate find what they are for, and the three a machine can decide alone find nothing here (0516).
import { describe, expect, it } from 'vitest';
import { onlyForTests, reportOf } from './consolidate.mjs';
import {
  namesNothing,
  oddNames,
  oldProposals,
  oldSkips,
  repository,
  sameAsEnglish,
  silentCounters,
  unfinished,
  unlinked,
  unmentionedCommands,
  unnumberedFixes,
  unusedTokens
} from './leftovers.mjs';

const now = Date.UTC(2026, 11, 22);
const files = (entries) => new Map(Object.entries(entries));

describe('what a pull request may not leave behind', () => {
  const all = repository();

  it('a document that names a file or a command that is gone', () => expect(namesNothing(all)).toEqual([]));
  it('a file named outside the table in AGENTS.md', () => expect(oddNames(all)).toEqual([]));
  it('a design token nothing reads', () => expect(unusedTokens(all)).toEqual([]));
});

describe('the searches', () => {
  it('find documents and pictures no other file names, by name or by folder', () => {
    const docs = {
      'docs/README.md': 'See [the guide](guide.md) and the pictures in `docs/design/reviews/0400/`.',
      'docs/guide.md': '',
      'docs/forgotten.md': 'forgotten.md is this file',
      'docs/design/reviews/0400/a-day.png': '',
      'docs/design/reviews/0401/lost-day.png': ''
    };
    expect(unlinked(files(docs))).toEqual(['docs/forgotten.md', 'docs/design/reviews/0401/lost-day.png']);
  });

  it('find commands and paths that do not exist, but not in the records of their day', () => {
    const text = 'Run `npm run gone` or `npm run dev`, then read `tools/gone.mjs` and `tools/here.mjs`.';
    const repo = files({
      'package.json': '{"scripts":{"dev":"x","lonely":"y"}}',
      'docs/deploy.md': text,
      'docs/decisions/0001-old.md': text,
      'tools/here.mjs': ''
    });
    expect(namesNothing(repo)).toEqual(['docs/deploy.md: npm run gone', 'docs/deploy.md: tools/gone.mjs']);
    expect(unmentionedCommands(repo)).toEqual(['lonely']);
  });

  it('find fixes whose row in the register has no pull request yet', () => {
    const rows = [
      '| R1 | A card jumped | #12 | a test |',
      '| R2 | A late sound | this PR | a test |',
      '| R3 | New | this PR | t |'
    ];
    const repo = files({ 'docs/quality/regressions.md': rows.join('\n') });
    expect(unnumberedFixes(repo, (row) => (row === '| R2 |' ? '#34' : undefined))).toEqual([
      'R2: #34',
      'R3: not merged yet'
    ]);
  });

  it('find decisions left as Proposed and skips nobody checked for long', () => {
    const decisions = files({
      'docs/decisions/0001-a.md': '# 0001 A\n\nProposed on 1 December 2026. Nothing.',
      'docs/decisions/0002-b.md': '# 0002 B\n\n**Status.** Proposed, 18 December 2026.',
      'docs/decisions/0003-c.md': '# 0003 C\n\n**Accepted** on 1 December 2026.'
    });
    expect(oldProposals(decisions, now)).toEqual(['docs/decisions/0001-a.md: Proposed 21 days ago']);
    const skip = (checked) => ({ at: 'a.spec.ts:1', reason: 'only Chrome', checked });
    expect(oldSkips(now, [skip('2026-12-01'), skip('2026-09-01')])).toEqual([
      'a.spec.ts:1: only Chrome, checked 2026-09-01'
    ]);
  });

  it('find counters, tokens, copy, names and notes left over', () => {
    expect(silentCounters(files({ 'apps/learner/src/a.ts': "count('launch.count')" }))).toContain('study.reveal');
    expect(silentCounters(files({ 'apps/learner/src/a.ts': "count('study.reveal')" }))).not.toContain('study.reveal');
    expect(
      unusedTokens(
        files({
          'packages/shared/src/tokens.css': ':root {\n  --tap: 44px;\n  --lost: 1px;\n}',
          'apps/learner/src/A.svelte': '<style>a { min-height: var(--tap); }</style>'
        })
      )
    ).toEqual(['--lost']);
    const copy = (text) => `export const s = {\n  name: 'Fluent',\n  body: '${text}'\n};`;
    const folder = 'apps/learner/src/lib/i18n/';
    expect(
      sameAsEnglish(
        files({
          [folder + 'strings.ts']: copy('Study every day'),
          [folder + 'strings-pt-br.ts']: copy('Estude todo dia'),
          [folder + 'strings-es.ts']: copy('Study every day'),
          [folder + 'strings-fr.ts']: copy('Étudiez chaque jour')
        })
      )
    ).toEqual(['es body: Study every day']);
    expect(
      oddNames(files({ 'tools/goodName.mjs': '', 'tools/good-name.test.mjs': '', 'apps/learner/src/card.svelte': '' }))
    ).toEqual(['tools/goodName.mjs', 'apps/learner/src/card.svelte']);
    expect(unfinished(files({ 'worker/src/a.ts': 'ok\n// TODO later' }))).toEqual(['worker/src/a.ts:2: // TODO later']);
  });
});

describe('the report', () => {
  it('lists the code only tests use, without the references kept for them', () => {
    const issues = [
      { file: 'worker/src/a.ts', files: [], exports: [{ name: 'old', line: 3 }] },
      { file: 'worker/src/b.ts', files: [{ name: 'worker/src/b.ts' }], exports: [] },
      { file: 'tools/quality/support/usage-rows.ts', files: [{ name: 'x' }], exports: [] }
    ];
    expect(onlyForTests(JSON.stringify({ issues }))).toEqual(['worker/src/a.ts:3: old', 'worker/src/b.ts']);
  });

  it('puts a failed check first, with its last lines, and leaves out searches that found nothing', () => {
    const report = reportOf(
      [
        { name: 'Formatting', ok: true, output: '' },
        { name: 'Unit tests', ok: false, output: 'expected 1 to be 2' }
      ],
      { 'Design tokens nothing reads': [], 'Notes to come back to': ['a.ts:1: note'] }
    );
    expect(report).toContain('1 of 2 checks failed');
    expect(report).toContain('- Passed: Formatting\n- FAILED: Unit tests');
    expect(report).toContain('expected 1 to be 2');
    expect(report).toContain('- a.ts:1: note');
    expect(report).not.toContain('tokens');
  });
});
