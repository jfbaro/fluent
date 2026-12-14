/**
 * Publish to production in staging's admin (decision 0081): the words the Production panel shows for a publish under
 * way or done, and the confirmation that says exactly what production gets.
 */
import type { PromotionRun } from '@fluent/shared/api';
import { formatDate } from './format.ts';

/** How often the panel asks again while a publish is under way */
export const PROMOTION_POLL_MS = 15_000;

/** A commit as people read it */
export const shortCommit = (commit: string) => commit.slice(0, 7);

/** One sentence on the latest publish to production */
export function runSentence(run: PromotionRun): string {
  const commit = run.commit ? ` ${shortCommit(run.commit)}` : '';
  const when = formatDate(run.startedAt);
  switch (run.state) {
    case 'waiting':
      return `Waiting for GitHub to start publishing${commit}, asked ${when}.`;
    case 'running':
      return `Publishing${commit} to production, started ${when}. It takes about 15 minutes.`;
    case 'published':
      return `The last publish to production${commit}, started ${when}, finished.`;
    case 'failed':
      return `The last publish to production${commit}, started ${when}, did not finish.`;
  }
}

/** The confirmation before a publish: what production gets, when phones take it, and how long it takes */
export function confirmQuestion(pass: { commit: string; releaseId: string }): string {
  return [
    'Publish to production?',
    `Production gets release ${pass.releaseId} from commit ${shortCommit(pass.commit)}, exactly as staging serves it now. Learners' phones take it at their next launch.`,
    'GitHub checks everything again before it changes production, and takes about 15 minutes.'
  ].join('\n\n');
}
