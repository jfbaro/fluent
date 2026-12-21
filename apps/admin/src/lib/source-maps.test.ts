import { describe, expect, it } from 'vitest';
import { decodeMappings, originalPlace, type SourceMap } from './source-maps.ts';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** One Base64 VLQ number, as a bundler writes it */
function vlq(n: number): string {
  let value = n < 0 ? (-n << 1) | 1 : n << 1;
  let out = '';
  do {
    let digit = value & 31;
    value >>>= 5;
    if (value) digit |= 32;
    out += B64[digit];
  } while (value);
  return out;
}
/** Mappings from absolute segments [generated column, source, line, column, name?], line by line */
function encode(lines: number[][][]): string {
  const last = [0, 0, 0, 0, 0];
  return lines
    .map((segments) => {
      last[0] = 0;
      return segments
        .map((s) =>
          s
            .map((n, f) => {
              const delta = n - last[f]!;
              last[f] = n;
              return vlq(delta);
            })
            .join('')
        )
        .join(',');
    })
    .join(';');
}

describe('source maps (decision 0484)', () => {
  const lines = [
    [
      [0, 0, 0, 0],
      [10, 0, 4, 2, 0],
      [250, 1, 120, 6, 1]
    ],
    [[3, 1, 130, 0]]
  ];
  const map: SourceMap = {
    sources: ['../../../apps/learner/src/main.ts', '../../../apps/learner/src/lib/study/study.svelte.ts'],
    names: ['start', 'rate'],
    mappings: encode(lines)
  };
  const decoded = decodeMappings(map.mappings);

  it('decodes each line’s segments with source, line, column and name carried across lines', () => {
    expect(decoded).toEqual(lines);
  });

  it('names the source place of a stack’s line and column, from the repository’s root', () => {
    expect(originalPlace(map, decoded, 1, 260)).toEqual({
      source: 'apps/learner/src/lib/study/study.svelte.ts',
      line: 121,
      column: 7,
      name: 'rate'
    });
    expect(originalPlace(map, decoded, 1, 11)).toMatchObject({
      source: 'apps/learner/src/main.ts',
      line: 5,
      name: 'start'
    });
    expect(originalPlace(map, decoded, 2, 2)).toBeNull();
    expect(originalPlace(map, decoded, 9, 1)).toBeNull();
  });
});
