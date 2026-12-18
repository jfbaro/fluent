import { describe, expect, it } from 'vitest';
import type { AudioIndexShard, ClipRef } from '@fluent/shared/catalog';
import { smartBatches, smartRoom } from '../sw/smart-download.ts';

const ids = Array.from({ length: 205 }, (_, i) => 'card' + i);
const clip = (id: string): ClipRef => ['/audio/' + id, id, 10_000];
const clips: AudioIndexShard['clips'] = Object.fromEntries(
  ids.map((id) => [id, { t: clip(id + 't'), m: clip(id + 'm'), x: clip(id + 'x') }])
);
const room = smartRoom({ usage: 0, quota: 100_000_000 }, 0);

describe('Smart download for a study day (0226)', () => {
  it('bounds a long plan at 200 ordered cards with three clips each', () => {
    const batches = [...smartBatches(ids, clips, new Map(), room)];
    expect(batches).toHaveLength(200);
    expect(batches.flat()).toHaveLength(600);
    expect(batches.at(-1)!.map((c) => c.sha256)).toEqual(['card199t', 'card199m', 'card199x']);
  });
  it('skips shared and verified clips and accepts only indexed cards', () => {
    const shared = { a: { t: clip('same'), m: clip('held') }, b: { x: clip('same'), m: clip('new') } };
    const held = new Map([['/audio/held', { sha256: 'held' }]]);
    expect([...smartBatches(['constructor', 'a', 'bad', 'b'], shared, held, room)].flat().map((c) => c.sha256)).toEqual(
      ['same', 'new']
    );
  });
  it('reserves 20 MB and metadata, stops before a partial card and leaves progress alone', () => {
    const left = smartRoom({ usage: 10_000_000, quota: 30_080_000 }, 0);
    expect([...smartBatches(ids, clips, new Map(), left)]).toHaveLength(1);
    expect(smartRoom({ usage: 0, quota: 1_000_000_000 }, 480_000_000)).toBe(0);
    expect(smartRoom({ usage: 80_000_000, quota: 100_000_000 }, 0)).toBe(0);
    expect(smartRoom({}, 0)).toBe(0);
    expect(smartRoom({ quota: 1e9, usage: NaN }, 0)).toBe(0);
  });
});
