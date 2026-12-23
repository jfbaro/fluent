/**
 * Reads one person's usage reports from their own store for the admin (decision 0570). A store that does not answer is
 * an error the admin sees, never a person shown with nothing.
 */
import type { Env } from '../env.ts';
import { HttpError } from '../http.ts';
import { sendToStore } from '../learner-store/store-client.ts';
import type { LearnerSummary, StoredDay } from './usage-store.ts';

async function ask<T>(env: Env, id: string, action: 'usage-summary' | 'usage-reports', from: string): Promise<T> {
  const answer = await sendToStore(env, id, action, undefined, Date.now(), { from });
  if (!answer.ok) throw new HttpError(503, 'USAGE_UNAVAILABLE', 'Try again shortly.', 30);
  return answer.json<T>();
}

/** Every report since a day, oldest first */
export const storedReports = (env: Env, id: string, from: string) => ask<StoredDay[]>(env, id, 'usage-reports', from);

/** The person's line in Admin › Usage › Learners */
export const storedSummary = (env: Env, id: string, from: string) =>
  ask<LearnerSummary>(env, id, 'usage-summary', from);
