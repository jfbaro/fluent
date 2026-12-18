import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const workflow = readFileSync(resolve(root, '.github/workflows/promote.yml'), 'utf8');

/** The job's steps, each as its own text, in order */
function steps(text) {
  const body = text.slice(text.indexOf('    steps:\n'));
  return body
    .split(/\n(?= {6}- )/)
    .slice(1)
    .map((step) => step.trim());
}

describe('Publish to production on GitHub (decision 0081)', () => {
  it('runs nothing from the commit, and holds no secret, until git has shown the commit is on main (R80)', () => {
    const all = steps(workflow);
    const checkout = all.findIndex((step) => step.includes('uses: actions/checkout@'));
    const onMain = all.findIndex((step) => /git merge-base --is-ancestor "\$COMMIT" origin\/main/.test(step));
    expect(checkout).toBeGreaterThanOrEqual(0);
    expect(onMain).toBe(checkout + 1);

    // The check is plain git, from the workflow on main: nothing in the commit can change or skip it. The commit
    // reaches the shell through the environment, never pasted into the script
    const check = all[onMain];
    const script = check.slice(check.indexOf('run:'));
    expect(script).not.toMatch(/npm|node |npx|\$\{\{/);
    expect(check).toMatch(/COMMIT: \$\{\{ inputs\.commit \}\}/);

    // Before it, no step installs or runs the commit's code or sees a secret
    for (const step of all.slice(0, onMain)) {
      expect(step).not.toMatch(/npm|setup-node|secrets\.|github\.token/);
    }
    // After it, the steps that do
    const later = all.slice(onMain + 1).join('\n');
    expect(later).toContain('npm ci');
    expect(later).toContain('secrets.FLUENT_SITE_FILES');
    expect(later).toContain('secrets.CLOUDFLARE_API_TOKEN');
  });
});

it('applies the current Full rule even when the candidate predates it', () => {
  const all = steps(workflow);
  const gate = all.findIndex((step) => step.includes('gate.requireFullRun(process.cwd())'));
  expect(gate).toBeGreaterThan(all.findIndex((step) => step.includes('git merge-base')));
  expect(all[gate]).toContain('git archive origin/main');
  expect(gate).toBeLessThan(all.findIndex((step) => step.includes('npm ci')));
});
