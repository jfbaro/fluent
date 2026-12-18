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

describe('the owner approves every publish to production (decision 0261)', () => {
  it('stops a run that was not approved before it reads a secret or installs anything', () => {
    const all = steps(workflow);
    const guard = all.findIndex((step) => step.includes('/approvals'));
    expect(guard).toBeGreaterThan(all.findIndex((step) => step.includes('git merge-base')));
    // Every step that holds or could reach a secret, or installs the commit's code, comes after it
    for (const needle of ['setup-node', 'npm ci', 'secrets.', 'npm run deploy']) {
      expect(
        all.findIndex((step) => step.includes(needle)),
        needle
      ).toBeGreaterThan(guard);
    }
    // It counts approvals GitHub recorded for this very run, with the run's own token, and refuses at none
    expect(all[guard]).toContain('GH_TOKEN: ${{ github.token }}');
    expect(all[guard]).toContain('RUN_ID: ${{ github.run_id }}');
    expect(all[guard]).toContain('select(.state == "approved")');
    expect(all[guard]).toMatch(/\|\| \{ echo ".*"; exit 1; \}/);
  });

  it('names the release in the run and hands it to the deploy, which refuses a different one', () => {
    expect(workflow).toMatch(
      /run-name: Publish \$\{\{ inputs\.commit \}\} \(release \$\{\{ inputs\.release \}\}\) to production/
    );
    expect(workflow).toMatch(/release:\n\s+description: .*\n\s+required: true/);
    const deploy = steps(workflow).find((step) => step.includes('npm run deploy'));
    expect(deploy).toContain('PROMOTE_RELEASE: ${{ inputs.release }}');
  });
});
