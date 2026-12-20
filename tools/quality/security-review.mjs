/** Summarise only known groups and public release identifiers. A skipped review is never a pass (0432). */
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isGeneration } from '../release/checked-publication.mjs';

const GROUPS = {
  security: 'Repository, CodeQL and OSV',
  contracts: 'Account and privacy contracts',
  public: 'Public staging release and headers',
  staging: 'Authenticated staging headers'
};

export function review(jobs) {
  const { generation, release } = jobs.public?.outputs ?? {};
  const observed = jobs.staging?.outputs?.review;
  const identified = isGeneration(generation) && typeof release === 'string' && /^[0-9a-f]{16}$/.test(release);
  const same = identified && generation === observed;
  const rows = [];
  let incomplete = false;
  let failed = false;
  for (const [key, label] of Object.entries(GROUPS)) {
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
    '## Weekly security · ' + status,
    '',
    '| Required checks | Result |',
    '| --- | --- |',
    ...rows,
    '',
    identified
      ? 'Public staging release ' + release + ', generation ' + generation + '.'
      : 'Public release unverified.',
    same ? 'Both roles saw that generation.' : 'Missing or inconsistent authenticated evidence.',
    'This review cannot authorise a deployment.'
  ].join('\n');
  return { passed: !failed && !incomplete, text };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = review(JSON.parse(process.env.RESULTS));
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.text + '\n');
  console.log(result.text);
  if (!result.passed) process.exitCode = 1;
}
