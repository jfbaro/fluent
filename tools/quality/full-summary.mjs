/**
 * Writes the one-page summary of a Full run (decision 0198) from every job's result, for the release record.
 */
import { isGeneration } from './staging/capture.mjs';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const groups = {
  checks: 'Format, types, unused code, unit tests and build',
  'every-journey': 'Chrome and Safari, all four parts each',
  updates: 'Every listed generation in both browsers',
  quality: 'Lighthouse, PWA, site, headers and size budgets',
  security: 'CodeQL, OSV, Semgrep, zizmor, secrets and dependency checks',
  staging: 'Authenticated staging headers',
  licences: 'Dependency licences',
  costs: 'D1, R2, Worker requests and local CPU'
};
export function summary(results, ref, attempt) {
  const lines = ['| Required checks | Result |', '| --- | --- |'];
  let passed = ref === 'refs/heads/main' && attempt === '1';
  lines.push('| Fresh run on main | ' + (passed ? 'success' : 'required') + ' |');
  for (const [key, label] of Object.entries(groups)) {
    const result = results[key]?.result ?? 'missing';
    if (result !== 'success') passed = false;
    let detail = result;
    if (key === 'staging' && result === 'success') {
      const review = results.staging.outputs?.review;
      if (review === 'unconfigured') detail = 'Skipped because SCAN_HEADER_SECRET is missing';
      else if (isGeneration(review)) detail = 'Passed on staging generation ' + review;
      else {
        detail = 'Missing staging result';
        passed = false;
      }
    }
    lines.push(`| ${label} | ${detail} |`);
  }
  return {
    passed,
    text: [
      '## Full ' + (passed ? 'passed' : 'failed'),
      '',
      ...lines,
      '',
      'See the job logs and artifacts for failures and measurements. This run does not deploy.',
      ''
    ].join('\n')
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = summary(JSON.parse(process.env.RESULTS), process.env.GITHUB_REF, process.env.GITHUB_RUN_ATTEMPT);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.text);
  console.log(result.text);
  if (!result.passed) {
    console.error('Full requires a fresh complete run on main.');
    process.exitCode = 1;
  }
}
