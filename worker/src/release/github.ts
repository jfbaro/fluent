/**
 * GitHub's REST API as staging's Worker calls it for Publish to production (decision 0081), with the fine-grained
 * token GITHUB_PROMOTE_TOKEN: the checks of a commit, whether main contains it, starting promote.yml and reading its
 * runs. Nothing else.
 */
import { REPOSITORY } from '@fluent/shared/repository';
import type { Env } from '../env.ts';
import { HttpError, OUTSIDE_CALL_MS } from '../http.ts';

const API = `https://api.github.com/repos/${REPOSITORY}`;

/**
 * One call. Answers null for 404 (a commit or workflow GitHub does not know). A refused token or a failing GitHub
 * becomes an error whose message says what to do.
 */
export async function github<T>(
  env: Env,
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: init.method ?? 'GET',
      signal: AbortSignal.timeout(OUTSIDE_CALL_MS),
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${env.GITHUB_PROMOTE_TOKEN}`,
        'User-Agent': 'fluent-staging',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body)
    });
  } catch {
    throw new HttpError(502, 'GITHUB_UNAVAILABLE', 'GitHub did not answer. Try again in a minute.');
  }
  if (res.status === 401 || res.status === 403)
    throw new HttpError(
      502,
      'GITHUB_REFUSED',
      "GitHub refused staging's token. Make a new one and run npm run setup:promote on the Mac."
    );
  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(502, 'GITHUB_UNAVAILABLE', `GitHub answered ${res.status}. Try again in a minute.`);
  return res.status === 204 ? ({} as T) : ((await res.json()) as T);
}
