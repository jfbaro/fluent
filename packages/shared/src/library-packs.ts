/**
 * The library's recordings in packs (decision 0351). Each cold recording waits 0.15 to 0.4 seconds for R2, which
 * has no region near most of the world, and a library has about ten thousand of them. A pack holds every recording
 * whose digest starts with the same two hex digits, so a library has at most 256 packs of about a megabyte, and one
 * new recording changes one pack. The publisher and the phone derive the same packs from the audio index, so the
 * index carries no offsets: the clips sorted by digest, end to end, under a name that is the digest of that list.
 */
import { sha256Hex } from './digest.ts';

/** Leading hex digits of a recording's digest that choose its pack */
const PREFIX = 2;

export interface PackedClip {
  sha256: string;
  bytes: number;
  /** Where the clip starts in its pack */
  offset: number;
}

export interface LibraryPack {
  url: string;
  bytes: number;
  clips: PackedClip[];
}

/** The packs that hold these recordings. Duplicates count once. */
export async function libraryPacks(clips: { sha256: string; bytes: number }[]): Promise<LibraryPack[]> {
  const groups = new Map<string, Map<string, number>>();
  for (const { sha256, bytes } of clips) {
    const prefix = sha256.slice(0, PREFIX);
    let group = groups.get(prefix);
    if (!group) groups.set(prefix, (group = new Map()));
    group.set(sha256, bytes);
  }
  const packs: LibraryPack[] = [];
  for (const prefix of [...groups.keys()].sort()) {
    let offset = 0;
    const packed = [...groups.get(prefix)!]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([sha256, bytes]) => {
        const clip = { sha256, bytes, offset };
        offset += bytes;
        return clip;
      });
    const name = await sha256Hex(packed.map((c) => `${c.sha256} ${c.bytes}`).join('\n'));
    packs.push({ url: `/audio/pack-${name}.bin`, bytes: offset, clips: packed });
  }
  return packs;
}

/** The runs of neighbouring clips a phone still lacks: each run is one byte range, so no clip is fetched twice. */
export function missingRuns(pack: LibraryPack, have: (sha256: string) => boolean): PackedClip[][] {
  const runs: PackedClip[][] = [];
  let run: PackedClip[] = [];
  for (const clip of pack.clips) {
    if (have(clip.sha256)) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(clip);
  }
  if (run.length) runs.push(run);
  return runs;
}
