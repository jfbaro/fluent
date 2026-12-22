/** Bind the protected browser sample to one dispatch, commit and observed staging release (0488). */
import { createHash, randomUUID } from 'node:crypto';
import { readPublication, requirePublication } from '../../release/checked-publication.mjs';
import { STAGING_ORIGIN, archive } from './policies.mjs';

/** The two workflows that take a sample from the Mac */
const WORKFLOWS = ['Verify staging', 'Weekly security'];
const MAX_AGE_MS = 15 * 60 * 1000;
const digest = (value) => createHash('sha256').update(value).digest('hex');

export function encodeSample({ generation, rows }, release, sha, workflow, run, createdMs = Date.now()) {
  archive({ generation, rows });
  if (
    String(release.generation) !== generation ||
    !Number.isSafeInteger(run) ||
    run < 1 ||
    !/^[a-f0-9]{40}$/.test(sha) ||
    !WORKFLOWS.includes(workflow)
  )
    throw Error('Cannot bind the staging check to this release.');
  const data = { generation, rows, release, sha, workflow, run, createdMs, nonce: randomUUID() };
  const value = Buffer.from(JSON.stringify(data)).toString('base64url');
  if (value.length > 48000) throw Error('Staging response policies exceed the transfer limit.');
  return { value, id: digest(value) };
}

export async function receiveSample(env, get, now = Date.now()) {
  const value = env.STAGING_BROWSER_SAMPLE;
  let sample, result;
  try {
    if (
      env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
      env.GITHUB_RUN_ATTEMPT !== '1' ||
      !value ||
      value.length > 48000 ||
      digest(value) !== env.STAGING_SAMPLE_ID
    )
      throw Error();
    sample = JSON.parse(Buffer.from(value, 'base64url').toString());
    const age = now - sample.createdMs;
    if (
      !Number.isSafeInteger(sample.run) ||
      sample.run < 1 ||
      String(sample.run) !== env.GITHUB_RUN_NUMBER ||
      !Number.isSafeInteger(sample.createdMs) ||
      age < -30000 ||
      age > MAX_AGE_MS ||
      !/^[a-f0-9]{40}$/.test(sample.sha) ||
      sample.sha !== env.GITHUB_SHA ||
      !WORKFLOWS.includes(sample.workflow) ||
      sample.workflow !== env.GITHUB_WORKFLOW ||
      String(sample.release.generation) !== sample.generation
    )
      throw Error();
    result = archive(sample);
  } catch {
    throw Error('Missing, expired or mismatched staging evidence. Start a fresh check on the trusted Mac.');
  }
  requirePublication(sample.release, await readPublication(STAGING_ORIGIN, get));
  return result;
}
