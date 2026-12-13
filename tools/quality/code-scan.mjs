#!/usr/bin/env node
/**
 * Static security scan with Semgrep Community Edition (free, runs here, sends nothing). The rules are the
 * security rules of the public semgrep/semgrep-rules repository at a pinned commit, so a scan gives the same
 * answer on every machine until the pin is moved on purpose. Needs `semgrep` (pip install semgrep).
 *
 *   node tools/quality/code-scan.mjs
 *
 * A finding that was reviewed and is safe gets a `// nosemgrep: <rule>` comment on its line saying why.
 * Workflow security is checked by zizmor instead (see .github/zizmor.yml), so the GitHub Actions rule that
 * asks for commit-pinned actions is left out here.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// No npm ci in this job, so nothing here may import a package
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const RULES_REPO = 'https://github.com/semgrep/semgrep-rules';
const RULES_COMMIT = '8eb1ac1eaf0926a8b0434a68552f74edcda40db4';
const RULES = join(ROOT, 'build/semgrep-rules');
const git = (...args) => execFileSync('git', ['-C', RULES, ...args], { stdio: 'inherit' });

if (!existsSync(join(RULES, '.git'))) {
  execFileSync('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', RULES_REPO, RULES], {
    stdio: 'inherit'
  });
  git('sparse-checkout', 'set', 'javascript', 'typescript', 'yaml/github-actions');
}
git('fetch', '--quiet', '--depth=1', 'origin', RULES_COMMIT);
git('checkout', '--quiet', RULES_COMMIT);

/** Every `security` folder under the JavaScript and TypeScript rules: correctness and style rules stay out */
function securityDirs(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) return [];
    return name === 'security' ? [path] : securityDirs(path);
  });
}
const configs = [
  ...securityDirs(join(RULES, 'javascript')),
  ...securityDirs(join(RULES, 'typescript')),
  // Secrets are gitleaks' job (.gitleaks.toml lists the published test values it allows)
  join(RULES, 'yaml/github-actions/security')
];
const ruleId = (path) => relative(ROOT, path).replaceAll('/', '.');

try {
  execFileSync(
    'semgrep',
    [
      'scan',
      '--metrics=off',
      '--disable-version-check',
      '--error',
      '--exclude=build',
      ...configs.flatMap((c) => ['--config', c]),
      '--exclude-rule',
      `${ruleId(join(RULES, 'yaml/github-actions/security'))}.github-actions-mutable-action-tag`
    ],
    { cwd: ROOT, stdio: 'inherit' }
  );
} catch (e) {
  console.error('\nSemgrep found problems (or could not run). Fix them, or mark a reviewed safe line with nosemgrep.');
  process.exit(typeof e.status === 'number' ? e.status : 1);
}
