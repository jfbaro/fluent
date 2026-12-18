// Online launches, ratings and frequency for 233 local browser study days.
// Remove offline launches before replay. See docs/operations/load-test.md.
const days = [
  [1, 1, 111],
  [1, 2, 37],
  [1, 5, 4],
  [2, 1, 9],
  [3, 1, 10],
  [3, 2, 27],
  [4, 1, 3],
  [4, 2, 17],
  [5, 2, 4],
  [5, 5, 11]
].flatMap(([launches, ratings, count]) => Array(count).fill({ launches, ratings }));

export function population(args) {
  const sizes = new Map([
    ['10k', 10000],
    ['100k', 100000],
    ['1m', 1000000]
  ]);
  if (args.length !== 1 || !sizes.has(args[0])) throw Error('Use npm run load-test -- 10k, 100k or 1m');
  return sizes.get(args[0]);
}

export const HOUR_INTERVAL = 10;

export function profile(n, sample = days) {
  // Keep one in ten identical to the hour in PR #140, section 9.1.
  if (n % HOUR_INTERVAL === 0) return { hour: true, launches: 1, ratings: 100, pushes: 14, clips: 30, signIn: false };
  // Visit each sample once per cycle even if its size is a multiple of 89.
  const stride = sample.length % 89 ? 89 : 1;
  const { launches, ratings } = sample[((n - Math.floor(n / HOUR_INTERVAL) - 1) * stride) % sample.length];
  const pushes = Math.ceil(ratings / 8);
  const clips = Math.max(3, Math.round(0.3 * ratings));
  return { hour: false, launches, ratings, pushes, clips, signIn: n % 100 === 1 };
}

export function batch(n, round, plan, day, now) {
  const boundary = (i) => Math.floor((i * plan.ratings) / plan.pushes);
  const changes = [];
  for (let i = boundary(round - 1); i < boundary(round); i++) {
    const at = now - (plan.ratings - i) * 24000;
    const after = { s: 3, d: 5, due: at + 259200000, last: at, st: 2, ss: 'review', reps: 2, lapses: 0, sd: 3, ls: 0 };
    changes.push({
      k: 'review',
      card: 'synthetic-' + i,
      at,
      day,
      grade: 3,
      ms: 24000,
      early: false,
      before: { ...after, due: at, last: at - 86400000, reps: 1 },
      after
    });
  }
  return { id: 'load-test-batch-' + n + '-' + round, changes };
}
