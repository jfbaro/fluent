import { expect, it } from 'vitest';
import { studyDrag } from '../../tests/perf/study-drag.mjs';

it('measures a single uninterrupted pointer stroke in each direction (R63)', async () => {
  for (const i of [0, 1]) {
    const events = [],
      positions = [];
    const page = {
      locator: () => ({ boundingBox: async () => ({ x: 0, y: 0, width: 340, height: 400 }) }),
      mouse: {
        down: async () => events.push('down'),
        up: async () => events.push('up'),
        move: async (x) => positions.push(x)
      }
    };
    await studyDrag(
      page,
      i,
      async (_, run) => run(),
      async () => {}
    );
    expect(events).toEqual(['down', 'up']);
    expect(positions.every((x, k) => k === 0 || (x - positions[k - 1]) * (i ? 1 : -1) > 0)).toBe(true);
    expect(positions.every((x) => x >= 0 && x <= 340)).toBe(true);
  }
});

it('paces each WebKit move so the stroke spans frames', async () => {
  let ticks = 0;
  const moves = [];
  const page = {
    locator: () => ({ boundingBox: async () => ({ x: 0, y: 0, width: 340, height: 400 }) }),
    evaluate: async () => ticks++,
    mouse: { down: async () => {}, up: async () => {}, move: async () => moves.push(ticks) }
  };
  await studyDrag(
    page,
    0,
    async (_, run) => run(),
    async () => {},
    true
  );
  expect(moves).toEqual(Array.from({ length: 31 }, (_, i) => i));
});
