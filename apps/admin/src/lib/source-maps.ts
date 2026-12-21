/**
 * Private source maps (decision 0484): a fault report's places in a minified learner script, shown as the file,
 * line and function of the source code. Each script's map is asked for once, at the first report that names it.
 */
import { api, ApiFailure } from './api.ts';

export interface SourceMap {
  sources: string[];
  names: string[];
  mappings: string;
}

/** A place in the source code: the file from the repository's root, its line and column from 1, the name there */
export interface SourcePlace {
  source: string;
  line: number;
  column: number;
  name?: string;
}

/** Generated column, then source, line, column and name, as absolute numbers */
type Segment = [number, number, number, number, number?];

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Every generated line's segments, decoded from the map's Base64 VLQ `mappings` */
export function decodeMappings(mappings: string): Segment[][] {
  const lines: Segment[][] = [];
  const state = [0, 0, 0, 0, 0];
  for (const line of mappings.split(';')) {
    const segments: Segment[] = [];
    state[0] = 0;
    for (const text of line.split(',')) {
      if (!text) continue;
      const fields: number[] = [];
      for (let i = 0, value = 0, shift = 0; i < text.length; i++) {
        const digit = B64.indexOf(text[i]!);
        value += (digit & 31) << shift;
        if (digit & 32) {
          shift += 5;
          continue;
        }
        fields.push(value & 1 ? -(value >>> 1) : value >>> 1);
        value = shift = 0;
      }
      fields.forEach((delta, f) => (state[f]! += delta));
      if (fields.length >= 4) segments.push(state.slice(0, fields.length >= 5 ? 5 : 4) as Segment);
    }
    lines.push(segments);
  }
  return lines;
}

/** A source path as the map writes it (../../../apps/learner/src/x.ts) from the repository's root */
const fromRoot = (source: string) => source.replace(/^(\.\.\/)+/, '');

/** The source place of `line` and `column` (both from 1, as a stack names them) in the script `map` maps */
export function originalPlace(map: SourceMap, lines: Segment[][], line: number, column: number): SourcePlace | null {
  const segments = lines[line - 1] ?? [];
  let found: Segment | undefined;
  for (const segment of segments) {
    if (segment[0] > column - 1) break;
    found = segment;
  }
  if (!found || map.sources[found[1]] === undefined) return null;
  const name = found[4] === undefined ? undefined : map.names[found[4]];
  return {
    source: fromRoot(map.sources[found[1]]!),
    line: found[2] + 1,
    column: found[3] + 1,
    ...(name ? { name } : {})
  };
}

const loaded = new Map<string, Promise<{ map: SourceMap; lines: Segment[][] } | null>>();

/** A frame's source place (file.js:line:column of a learner script), or null where no map was published for it */
export async function sourcePlace(frame: string): Promise<SourcePlace | null> {
  const [, script, line, column] = /^([\w.-]+\.js):(\d+):(\d+)$/.exec(frame) ?? [];
  if (!script) return null;
  let entry = loaded.get(script);
  if (!entry) {
    entry = api<SourceMap>(`/api/v1/admin/source-maps/${script}`).then(
      (map) => ({ map, lines: decodeMappings(map.mappings) }),
      (err) => {
        if (err instanceof ApiFailure && err.status === 404) return null;
        loaded.delete(script);
        throw err;
      }
    );
    loaded.set(script, entry);
  }
  const found = await entry;
  return found && originalPlace(found.map, found.lines, Number(line), Number(column));
}
