import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';
import { missing } from './done.mjs';

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const describeChange = ({ kind = 'upkeep', areas = 'listen', outside = 'none', diagrams = 'not affected' } = {}) => `
## What changes and why

Listen plays the hardest first.

## Scope

- Kind: ${kind}
- Areas: ${areas}
- Outside the areas: ${outside}
- Diagrams: ${diagrams}

## What ran

npm test: all passed.

## What did not run

A real iPhone.
`;
const LISTEN = 'apps/learner/src/lib/listen/listen-pass.ts';
const LISTEN_TEST = 'apps/learner/src/lib/listen/listen-pass.test.ts';

describe('the job Done (0510)', () => {
  it('accepts a change that says everything', () => {
    expect(missing({ body: describeChange(), files: [LISTEN, LISTEN_TEST, 'docs/README.md'] })).toEqual([]);
  });

  it('asks for every field when the template is left as it came', () => {
    const problems = missing({ body: read('.github/pull_request_template.md'), files: [LISTEN] });
    expect(problems).toHaveLength(5);
    expect(problems.join('\n')).toMatch(/what changes and why[\s\S]*Kind[\s\S]*Areas[\s\S]*What ran[\s\S]*did not run/);
  });

  it('reads the template’s own fields and headings, so renaming one there fails here', () => {
    const filled = read('.github/pull_request_template.md')
      .replace(/^- Kind:/m, '- Kind: upkeep')
      .replace(/^- Areas:/m, '- Areas: listen')
      .replace(/^(## (?:What).*)$/gm, '$1\n\nSomething.\n');
    expect(missing({ body: filled, files: [LISTEN] })).toEqual([]);
    expect(filled).toMatch(/^- Outside the areas: none$/m);
    expect(filled).toMatch(/^- Diagrams: not affected$/m);
  });

  it('names a file outside the areas until the pull request says why', () => {
    const files = [LISTEN, 'worker/src/mail/mail.ts'];
    expect(missing({ body: describeChange(), files }).join()).toContain('worker/src/mail/mail.ts');
    expect(missing({ body: describeChange({ outside: 'the mail shares its clock' }), files })).toEqual([]);
    expect(missing({ body: describeChange({ areas: 'listen, sign-in' }), files })).toEqual([]);
  });

  it('refuses an area that does not exist', () => {
    expect(missing({ body: describeChange({ areas: 'player' }), files: [LISTEN] }).join()).toContain('player');
  });

  it('asks a fix for its test, and for an R number when the app changed', () => {
    const body = describeChange({ kind: 'fix' });
    expect(missing({ body, files: [LISTEN] })).toHaveLength(2);
    const files = [LISTEN, LISTEN_TEST, 'docs/quality/regressions.md'];
    expect(missing({ body, files, register: ' | R1 | An old row |' })).toHaveLength(1);
    expect(missing({ body, files, register: '+| R501 | Listen forgot its place |' })).toEqual([]);
  });

  it('asks no R number for a fix to a test or a tool', () => {
    const files = ['tools/quality/full-summary.mjs', 'tools/quality/full-command.test.mjs'];
    expect(missing({ body: describeChange({ kind: 'fix', areas: 'tools' }), files })).toEqual([]);
  });

  it('asks changed behaviour for its promise and its test', () => {
    const body = describeChange({ kind: 'behaviour' });
    expect(missing({ body, files: [LISTEN] })).toHaveLength(2);
    expect(missing({ body, files: [LISTEN, LISTEN_TEST, 'docs/product/requirements.md'] })).toEqual([]);
  });

  it('asks about the diagrams when storage, the service worker or publication changes', () => {
    const files = ['worker/migrations/0099_example.sql'];
    const body = (diagrams) => describeChange({ areas: 'worker', diagrams });
    expect(missing({ body: body('not affected'), files }).join()).toContain('Diagrams');
    expect(missing({ body: body('an index only, no new store'), files })).toEqual([]);
    expect(missing({ body: body('not affected'), files: [...files, 'docs/architecture/system-diagrams.md'] })).toEqual(
      []
    );
  });

  it('never takes a hint inside a comment for an answer', () => {
    const body = describeChange().replace('A real iPhone.', '<!-- for example a real iPhone -->');
    expect(missing({ body, files: [LISTEN] })).toEqual([expect.stringContaining('did not run')]);
  });
});

describe('the rule every agent reads first', () => {
  it('has ten items, and the agents’ instructions send them there', () => {
    const [rule] = read('docs/done.md').split('\n## ');
    expect(rule.match(/^\d+\. /gm)).toHaveLength(10);
    for (const file of ['AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md'])
      expect(read(file), file).toContain('docs/done.md');
  });
});
