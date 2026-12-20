import { describe, expect, it } from 'vitest';
import { libraryPacks, missingRuns } from './library-packs.ts';

const hex = (prefix: string, n: number) => (prefix + n.toString(16).padStart(62, '0')).slice(0, 64);

describe('library packs', () => {
  it('groups recordings by the first two digits of their digest, sorted, end to end', async () => {
    const clips = [
      { sha256: hex('ab', 2), bytes: 30 },
      { sha256: hex('01', 1), bytes: 10 },
      { sha256: hex('ab', 1), bytes: 20 },
      { sha256: hex('ab', 1), bytes: 20 }
    ];
    const packs = await libraryPacks(clips);
    expect(packs.map((p) => p.clips.map((c) => [c.sha256.slice(0, 2), c.offset, c.bytes]))).toEqual([
      [['01', 0, 10]],
      [
        ['ab', 0, 20],
        ['ab', 20, 30]
      ]
    ]);
    expect(packs[1]!.bytes).toBe(50);
    expect(packs[0]!.url).toMatch(/^\/audio\/pack-[0-9a-f]{64}\.bin$/);
  });

  it('names a pack by its contents, so the same recordings always make the same pack', async () => {
    const a = [{ sha256: hex('ab', 1), bytes: 20 }];
    const [first] = await libraryPacks(a);
    const [again] = await libraryPacks([...a]);
    const [changed] = await libraryPacks([{ sha256: hex('ab', 1), bytes: 21 }]);
    expect(again!.url).toBe(first!.url);
    expect(changed!.url).not.toBe(first!.url);
  });

  it('asks only for the clips a phone lacks, one range per run of neighbours', async () => {
    const [pack] = await libraryPacks([1, 2, 3, 4, 5].map((n) => ({ sha256: hex('ab', n), bytes: 10 })));
    const held = new Set([hex('ab', 2), hex('ab', 5)]);
    expect(missingRuns(pack!, (sha) => held.has(sha)).map((run) => run.map((c) => c.offset))).toEqual([[0], [20, 30]]);
    expect(missingRuns(pack!, () => true)).toEqual([]);
  });
});
