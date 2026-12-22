/**
 * The summary of the weekly security review (0432) and, when VERIFY_GENERATION names one, of the check of the release
 * staging serves (0513). Only known groups and public release identifiers. A skipped check is never a pass.
 */
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isGeneration } from '../release/checked-publication.mjs';

const STAGING = { public: 'Public staging release and headers', staging: 'Authenticated staging headers' };
const WEEKLY = { security: 'Repository, CodeQL and OSV', contracts: 'Account and privacy contracts', ...STAGING };

/** `wanted` is the generation a check of staging was started for; the weekly review takes whichever is live */
export function review(jobs, wanted) {
  const weekly = wanted === undefined;
  const { generation, release } = jobs.public?.outputs ?? {};
  const observed = jobs.staging?.outputs?.review;
  const identified = isGeneration(generation) && typeof release === 'string' && /^[0-9a-f]{16}$/.test(release);
  const same = identified && generation === observed && (weekly || generation === wanted);
  const rows = [];
  let incomplete = false;
  let failed = false;
  for (const [key, label] of Object.entries(weekly ? WEEKLY : STAGING)) {
    const result = jobs[key]?.result;
    const missing =
      (key === 'security' && jobs.security?.outputs?.extended !== 'true') ||
      (key === 'public' && !identified) ||
      (key === 'staging' && !same);
    if (result === 'failure') failed = true;
    if (missing || (result !== 'success' && result !== 'failure')) incomplete = true;
    const status = result === 'failure' ? 'failed' : missing || result !== 'success' ? 'incomplete' : 'passed';
    rows.push('| ' + label + ' | ' + status + ' |');
  }
  const status = incomplete ? 'INCOMPLETE' : failed ? 'FAILED' : 'PASSED';
  const text = [
    (weekly ? '## Weekly security · ' : '## Verify staging · ') + status,
    '',
    '| Required checks | Result |',
    '| --- | --- |',
    ...rows,
    '',
    identified
      ? 'Public staging release ' + release + ', generation ' + generation + '.'
      : 'Public release unverified.',
    same ? 'Both roles saw that generation.' : 'Missing or inconsistent authenticated evidence.',
    weekly || failed || incomplete
      ? 'This run cannot authorise a deployment.'
      : 'Production may take this generation once Full passed on its commit.'
  ].join('\n');
  return { passed: !failed && !incomplete, text };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = review(JSON.parse(process.env.RESULTS), process.env.VERIFY_GENERATION);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.text + '\n');
  console.log(result.text);
  if (!result.passed) process.exitCode = 1;
}
