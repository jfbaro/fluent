/** Pass a value to the GitHub CLI through stdin for a named environment in Fluent (0081, 0488). */
import { execFileSync } from 'node:child_process';
import { REPOSITORY } from '../../packages/shared/src/repository.ts';
export function setEnvironmentSecret(environment, name, value) {
  execFileSync('gh', ['secret', 'set', name, '--env', environment, '--repo', REPOSITORY], {
    input: value,
    stdio: ['pipe', 'inherit', 'inherit']
  });
}
