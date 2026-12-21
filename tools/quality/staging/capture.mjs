/** Accept one protected staging sample, or make the same reads with dedicated test sessions (0488). */
import { archive, readAccounts } from './policies.mjs';
import { receiveSample } from './sample.mjs';
import { writeCachePolicies } from './nuclei.mjs';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const SESSION = /^(?:[\w-]{1,80}\.[a-f0-9]{64}\.)?[a-f0-9]{64}$/;

export async function capture(env, get = fetch) {
  if (env.STAGING_SAMPLE_ID) return receiveSample(env, get);
  const marker = env.SCAN_HEADER_SECRET;
  if (!marker) return null;
  const sessions = { learner: env.STAGING_LEARNER_SESSION, admin: env.STAGING_ADMIN_SESSION };
  if (!/^[\x21-\x7e]{1,256}$/.test(marker) || !Object.values(sessions).every((value) => SESSION.test(value)))
    throw Error('Check the staging marker and both session values.');
  const sample = await readAccounts(
    (role, url, marker) =>
      get(url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: { 'x-fluent-scan': marker, cookie: '__Host-fluent_session=' + sessions[role] }
      }),
    marker,
    null,
    Object.values(sessions)
  );
  return archive(sample);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const env = process.env;
  if (
    !['workflow_dispatch', 'schedule'].includes(env.GITHUB_EVENT_NAME) ||
    env.GITHUB_REF !== 'refs/heads/main' ||
    env.GITHUB_REPOSITORY !== 'jfbaro/fluent'
  )
    throw Error('Staging checks require a trusted review on main.');
  const result = await capture(env).catch((error) => {
    if (!env.STAGING_SAMPLE_ID && ['learner', 'admin'].includes(error.loginRole)) {
      const note =
        'The hosted ' +
        error.loginRole +
        ' session returned 401. On the trusted Mac run `npm run setup:weekly -- ' +
        error.loginRole +
        '`.';
      appendFileSync(env.GITHUB_STEP_SUMMARY, note + '\n');
      console.error(note);
    }
    throw error;
  });
  if (result) {
    const dir = join(env.RUNNER_TEMP, 'fluent-staging');
    mkdirSync(dir, { mode: 0o700 });
    writeFileSync(join(dir, 'responses.har'), JSON.stringify(result));
    writeCachePolicies(join(dir, 'policies'), result);
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      'Checked both sessions on staging generation ' +
        result.log.comment +
        '. This generation may predate the candidate.\n'
    );
  } else if (env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_WORKFLOW === 'CI') {
    // Preserve manual Full's existing result under 0246 until both staging accounts are ready.
    const note = 'Skipped staging security checks because SCAN_HEADER_SECRET is missing. No site was contacted.';
    console.log('::notice::' + note);
    appendFileSync(env.GITHUB_STEP_SUMMARY, note + '\n');
  } else {
    const note = 'INCOMPLETE. The staging marker is missing. No authenticated read was made.';
    console.error('::error::' + note);
    process.exitCode = 1;
    appendFileSync(env.GITHUB_STEP_SUMMARY, note + '\n');
  }
  appendFileSync(env.GITHUB_OUTPUT, 'review=' + (result?.log.comment ?? 'unconfigured') + '\n');
}
