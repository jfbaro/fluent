/**
 * When Fluent invites the learner to share it (docs/decisions/0044-share-fluent.md): once per phone, on the All done
 * card, right after the learner finished a strong day of study, and never in the same moment as another offer.
 * Once shown it never comes back, whatever the answer; Settings › About keeps Share Fluent.
 */
import type { ReviewRecord, UserDb } from './storage/db.ts';
import { readPrompts, writePrompts } from './storage/device-prompts.ts';
import { dayKey } from './local-day.ts';
import { usage } from './usage/usage.ts';

/** Ratings today, first sightings included: a full session, not a quick look */
export const INVITATION_MIN_RATINGS = 30;
/** Ratings today of cards seen before; a first sighting cannot be right or wrong */
export const INVITATION_MIN_SEEN = 10;
/** Share of those ratings that were not missed */
export const INVITATION_MIN_RIGHT = 0.8;
/** Different days with at least one rating, today included: someone who keeps coming back */
export const INVITATION_MIN_STUDY_DAYS = 3;

/** A strong day of study: a full session, most cards right, and not the learner's first days with Fluent */
export function strongDay(reviews: readonly ReviewRecord[], today: string): boolean {
  const days = new Set<string>();
  let ratings = 0;
  let seen = 0;
  let right = 0;
  for (const r of reviews) {
    days.add(r.day);
    if (r.day !== today) continue;
    ratings++;
    if (!r.before || r.before.state === 0) continue;
    seen++;
    if (r.grade > 1) right++;
  }
  return (
    days.size >= INVITATION_MIN_STUDY_DAYS &&
    ratings >= INVITATION_MIN_RATINGS &&
    seen >= INVITATION_MIN_SEEN &&
    right >= seen * INVITATION_MIN_RIGHT
  );
}

/**
 * Whether to invite now, on the All done card. `finishedHere`: the learner finished the plan during this visit,
 * rather than opening Fluent onto a plan already done. `otherOffer`: another note or offer is on screen. The review
 * log is read only when everything else allows the invitation.
 */
export async function invitationDue(
  db: UserDb,
  { finishedHere, otherOffer }: { finishedHere: boolean; otherOffer: boolean },
  now = Date.now()
): Promise<boolean> {
  if (!finishedHere || otherOffer || readPrompts().shareInvited) return false;
  return strongDay(await db.allReviews(), dayKey(now));
}

/** The invitation is on screen: it is never shown again on this phone */
export function markInvited(): void {
  writePrompts({ shareInvited: true });
  usage.count('share.offered');
}

/** Not now on the invitation */
export function declineInvitation(): void {
  usage.count('share.notNow');
}
