/** Check the current public staging release independently of the two dedicated sessions (0432). */
import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { readPublication, requirePublication } from '../../release/checked-publication.mjs';
import { STAGING_ORIGIN } from './policies.mjs';

const release = await readPublication(STAGING_ORIGIN);
try {
  execFileSync(process.execPath, ['tools/quality/headers.mjs'], {
    env: { ...process.env, BASE: STAGING_ORIGIN },
    stdio: 'ignore',
    timeout: 60000
  });
} catch {
  throw Error('Staging did not pass the public security header checks.');
}
requirePublication(release, await readPublication(STAGING_ORIGIN));
appendFileSync(process.env.GITHUB_OUTPUT, 'generation=' + release.generation + '\nrelease=' + release.releaseId + '\n');
