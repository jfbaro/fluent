/**
 * Properties of how files reach the phone (decisions 0073, 0226, 0303, 0350 and 0351): the byte range a player asks for,
 * bytes written as text, the library packs and the runs a phone still lacks, the window of downloads in flight, and
 * how much Smart download may take. Files arrive in any order, fail or never answer.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fromBase64, fromBase64Url, toBase64, toBase64Url, toHex } from '../../packages/shared/src/bytes.ts';
import { libraryPacks, missingRuns, type LibraryPack } from '../../packages/shared/src/library-packs.ts';
import { byteRange, contentRange } from '../../packages/shared/src/served-files.ts';
import type { ClipRef } from '../../packages/shared/src/catalog.ts';
import { libraryFits, transfer } from '../../apps/learner/src/sw/library-transfer.ts';
import { smartBatches, smartRoom } from '../../apps/learner/src/sw/smart-download.ts';
import { SMART_CARDS } from '../../apps/learner/src/lib/release/sw-protocol.ts';
import { runs } from './property-runs.ts';

describe('the byte range a player asks for (RFC 9110, section 14)', () => {
  const digits = fc.oneof(
    fc.nat({ max: 2000 }).map(String),
    fc.bigInt({ min: 0n, max: 10n ** 22n }).map(String),
    fc.nat({ max: 50 }).map((n) => '000' + n)
  );
  const spec = fc.oneof(
    fc.record({ kind: fc.constant('span' as const), a: digits, b: digits }),
    fc.record({ kind: fc.constant('from' as const), a: digits }),
    fc.record({ kind: fc.constant('suffix' as const), n: digits })
  );
  const size = fc.oneof(fc.nat({ max: 3000 }), fc.integer({ min: 0, max: 2 ** 40 }));
  type Spec = typeof spec extends fc.Arbitrary<infer T> ? T : never;

  /** The range the RFC gives, worked out with exact integers */
  function expected(s: Spec, n: number) {
    const total = BigInt(n);
    let first: bigint;
    let last: bigint;
    if (s.kind === 'suffix') {
      const suffix = BigInt(s.n);
      if (suffix === 0n || total === 0n) return 'invalid';
      first = total > suffix ? total - suffix : 0n;
      last = total - 1n;
    } else {
      first = BigInt(s.a);
      last = s.kind === 'span' ? BigInt(s.b) : total - 1n;
      if (last < first || first >= total) return 'invalid';
      if (last > total - 1n) last = total - 1n;
    }
    return { offset: Number(first), length: Number(last - first + 1n) };
  }

  it('gives the part the RFC gives, refuses what it refuses, and its Content-Range says the same', async () => {
    await fc.assert(
      fc.asyncProperty(spec, size, fc.constantFrom('', ' ', '  '), async (s, n, pad) => {
        const header =
          s.kind === 'span' ? `bytes=${s.a}-${s.b}` : s.kind === 'from' ? `bytes=${s.a}-` : `bytes=-${s.n}`;
        const range = byteRange(pad + header + pad, n);
        expect(range).toEqual(expected(s, n));
        if (range !== 'invalid' && range !== null)
          expect(contentRange(range, n)).toBe(`bytes ${range.offset}-${range.offset + range.length - 1}/${n}`);
      }),
      runs(1000)
    );
  });

  it('whatever the header, the answer is no range, a refusal, or a part inside the file', async () => {
    const header = fc.oneof(
      fc.constant(null),
      fc.string(),
      fc.string({ unit: fc.constantFrom(...'bytes=-,0123456789 '), maxLength: 30 })
    );
    await fc.assert(
      fc.asyncProperty(header, size, async (h, n) => {
        const range = byteRange(h, n);
        if (!h) expect(range).toBeNull();
        else if (range !== 'invalid') {
          expect(range).not.toBeNull();
          expect(Number.isSafeInteger(range!.offset) && range!.offset >= 0).toBe(true);
          expect(range!.length).toBeGreaterThanOrEqual(1);
          expect(range!.offset + range!.length).toBeLessThanOrEqual(n);
        }
      }),
      runs(1000)
    );
  });
});

describe('bytes as text', () => {
  const bytes = fc.uint8Array({ maxLength: 300 });

  it('hex, base64 and base64url read back the same bytes and match the standard encodings', async () => {
    await fc.assert(
      fc.asyncProperty(bytes, fc.array(fc.nat(), { maxLength: 4 }), async (b, breaks) => {
        const buffer = Buffer.from(b);
        expect(toHex(b)).toBe(buffer.toString('hex'));
        expect(toHex(b.buffer)).toBe(buffer.toString('hex'));
        expect(toBase64(b)).toBe(buffer.toString('base64'));
        expect([...fromBase64(toBase64(b))]).toEqual([...b]);
        const url = toBase64Url(b);
        expect(url).toBe(buffer.toString('base64url'));
        expect([...fromBase64Url(url)]).toEqual([...b]);
        // A pasted key may keep its padding or have line breaks and spaces anywhere
        let pasted = toBase64(b).replace(/\+/g, '-').replace(/\//g, '_');
        for (const at of breaks) {
          const i = at % (pasted.length + 1);
          pasted = pasted.slice(0, i) + (at % 2 ? '\n' : ' ') + pasted.slice(i);
        }
        expect([...fromBase64Url(pasted)]).toEqual([...b]);
      }),
      runs(500)
    );
  });
});

/** A recording's digest: few leading pairs, so packs hold several clips; its size follows from it, as on the server */
const sha = fc
  .tuple(
    fc.constantFrom('00', '0a', 'ff', '7c'),
    fc.string({ unit: fc.constantFrom(...'0123456789abcdef'), minLength: 62, maxLength: 62 })
  )
  .map(([prefix, rest]) => prefix + rest);
const clip = sha.map((sha256) => ({ sha256, bytes: parseInt(sha256.slice(2, 7), 16) % 90_000 }));

describe('library packs (decision 0351)', () => {
  function checkPacks(packs: LibraryPack[], clips: { sha256: string; bytes: number }[]) {
    const distinct = new Map(clips.map((c) => [c.sha256, c.bytes]));
    const seen = new Set<string>();
    for (const pack of packs) {
      expect(pack.url).toMatch(/^\/audio\/pack-[0-9a-f]{64}\.bin$/);
      let offset = 0;
      for (const c of pack.clips) {
        expect(c.sha256.slice(0, 2)).toBe(pack.clips[0]!.sha256.slice(0, 2));
        expect(c.offset).toBe(offset);
        expect(c.bytes).toBe(distinct.get(c.sha256));
        expect(seen.has(c.sha256)).toBe(false);
        seen.add(c.sha256);
        offset += c.bytes;
      }
      expect(pack.bytes).toBe(offset);
      const order = pack.clips.map((c) => c.sha256);
      expect(order).toEqual([...order].sort());
    }
    expect([...seen].sort()).toEqual([...distinct.keys()].sort());
  }

  it('holds every recording once, end to end, in packs that do not depend on the order of the index', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(clip, { maxLength: 40 }), fc.nat(), async (clips, turn) => {
        const packs = await libraryPacks(clips);
        checkPacks(packs, clips);
        const k = clips.length ? turn % clips.length : 0;
        const turned = [...clips.slice(k), ...clips.slice(0, k)].reverse();
        expect(await libraryPacks(turned)).toEqual(packs);
      }),
      runs(200)
    );
  });

  it('one new recording changes one pack, so a phone downloads one pack again, not the library', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(clip, { maxLength: 40 }), clip, async (clips, added) => {
        fc.pre(!clips.some((c) => c.sha256 === added.sha256));
        const before = new Map((await libraryPacks(clips)).map((p) => [p.url, p]));
        const after = await libraryPacks([...clips, added]);
        const changed = after.filter((p) => !before.has(p.url));
        expect(changed).toHaveLength(1);
        expect(changed[0]!.clips.some((c) => c.sha256 === added.sha256)).toBe(true);
        expect(after.length - changed.length).toBe(before.size - (after.length === before.size ? 1 : 0));
        for (const p of after) if (before.has(p.url)) expect(p).toEqual(before.get(p.url));
      }),
      runs(200)
    );
  });

  it('the runs a phone still lacks cover each missing recording once, each run one unbroken byte range', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(clip, { minLength: 1, maxLength: 40 }), fc.func(fc.boolean()), async (clips, held) => {
        for (const pack of await libraryPacks(clips)) {
          const has = (s: string) => held(s);
          const lacking = missingRuns(pack, has);
          expect(lacking.flat()).toEqual(pack.clips.filter((c) => !has(c.sha256)));
          for (const run of lacking) {
            expect(run.length).toBeGreaterThan(0);
            for (let i = 1; i < run.length; i++) expect(run[i]!.offset).toBe(run[i - 1]!.offset + run[i - 1]!.bytes);
          }
          // Runs are as long as they can be: a recording the phone has stands between two of them
          const index = (c: (typeof pack.clips)[number]) => pack.clips.indexOf(c);
          for (const run of lacking)
            for (let i = 1; i < run.length; i++) expect(index(run[i]!)).toBe(index(run[i - 1]!) + 1);
          for (let r = 1; r < lacking.length; r++) {
            const between = pack.clips.slice(index(lacking[r - 1]!.at(-1)!) + 1, index(lacking[r]![0]!));
            expect(between.length).toBeGreaterThan(0);
            expect(between.every((c) => has(c.sha256))).toBe(true);
          }
        }
      }),
      runs(200)
    );
  });
});

describe('the window of downloads in flight (decision 0350)', () => {
  const outcome = fc.record({
    pick: fc.nat(),
    result: fc.oneof(
      { weight: 12, arbitrary: fc.constant('ok' as const) },
      fc.constant('fail' as const),
      fc.constant('throw' as const)
    ),
    ms: fc.oneof(fc.integer({ min: 0, max: 400 }), fc.integer({ min: 0, max: 30_000 }))
  });

  it('starts each file once and in order, never more than the window, stops starting after a failure, and answers last', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 400 }),
        // The window never shrinks below 4 files, so it takes a most of 4 or more, as the app passes (128 and 16)
        fc.oneof(fc.constantFrom(16, 128), fc.integer({ min: 4, max: 40 })),
        fc.array(outcome, { minLength: 1, maxLength: 60 }),
        async (count, maxWidth, outcomes) => {
          const files = Array.from({ length: count }, (_, i) => i);
          let clock = 0;
          const started: number[] = [];
          const pending: { file: number; ok: (v: boolean) => void; no: (e: Error) => void }[] = [];
          let peak = 0;
          let failedAt: number | null = null;
          const send = (file: number) =>
            new Promise<boolean>((ok, no) => {
              started.push(file);
              pending.push({ file, ok, no });
              peak = Math.max(peak, pending.length);
            });
          let answer: boolean | null = null;
          let pendingAtAnswer = -1;
          void transfer(files, send, maxWidth, () => clock).then((v) => {
            answer = v;
            pendingAtAnswer = pending.length;
          });
          const flush = () => new Promise((resolve) => setImmediate(resolve));
          await flush();
          expect(pending.length).toBeLessThanOrEqual(Math.min(4, maxWidth));
          for (let step = 0; pending.length; step++) {
            const o = outcomes[step % outcomes.length]!;
            const [done] = pending.splice(o.pick % pending.length, 1);
            clock += o.ms;
            const result = step < outcomes.length ? o.result : 'ok';
            if (result !== 'ok') failedAt ??= started.length;
            if (result === 'throw') done!.no(new Error('network'));
            else done!.ok(result === 'ok');
            await flush();
            expect(pending.length).toBeLessThanOrEqual(maxWidth);
          }
          expect(answer, 'the download answers').not.toBeNull();
          expect(pendingAtAnswer).toBe(0);
          expect(started).toEqual(files.slice(0, started.length));
          expect(peak).toBeLessThanOrEqual(maxWidth);
          if (failedAt === null) {
            expect(answer).toBe(true);
            expect(started).toHaveLength(count);
          } else {
            expect(answer).toBe(false);
            expect(started).toHaveLength(failedAt);
          }
        }
      ),
      runs(300)
    );
  });
});

describe('Smart download (decision 0226)', () => {
  const estimate = fc.record(
    {
      quota: fc.oneof(fc.nat({ max: 2e9 }), fc.constant(Number.NaN), fc.constant(Infinity)),
      usage: fc.oneof(fc.nat({ max: 2e9 }), fc.constant(-1), fc.constant(Number.NaN))
    },
    { requiredKeys: [] }
  );

  it('the room it takes is never negative, never past 500 MB, and shrinks as the phone fills', async () => {
    await fc.assert(
      fc.asyncProperty(estimate, fc.nat({ max: 2e9 }), fc.nat({ max: 1e9 }), async (e, stored, more) => {
        const room = smartRoom(e, stored);
        expect(room >= 0 && room <= 500_000_000).toBe(true);
        expect(smartRoom(e, stored + more)).toBeLessThanOrEqual(room);
        // A browser that withholds or garbles the estimate gives no room at all; a real one gives less as it fills
        const { usage, quota } = e;
        if (typeof usage !== 'number' || typeof quota !== 'number' || !(usage >= 0) || !Number.isFinite(quota)) {
          expect(room).toBe(0);
          return;
        }
        expect(smartRoom({ usage: usage + more, quota }, stored)).toBeLessThanOrEqual(room);
        expect(smartRoom({ usage, quota: quota + more }, stored)).toBeGreaterThanOrEqual(room);
      }),
      runs(500)
    );
  });

  it('a library that fits still fits when smaller or with more room', async () => {
    await fc.assert(
      fc.asyncProperty(estimate, fc.nat({ max: 2e9 }), fc.nat({ max: 1e9 }), async (e, bytes, less) => {
        if (!libraryFits(bytes, e)) return;
        expect(libraryFits(Math.max(0, bytes - less), e)).toBe(true);
        if (typeof e.quota === 'number' && e.quota)
          expect(libraryFits(bytes, { ...e, quota: e.quota + less })).toBe(true);
      }),
      runs(500)
    );
  });

  const url = fc.integer({ min: 0, max: 30 }).map((n) => `/audio/c${n}.mp3`);
  const ref: fc.Arbitrary<ClipRef> = fc.tuple(url, sha, fc.integer({ min: 0, max: 200_000 }));
  const shard = fc.dictionary(
    fc.integer({ min: 0, max: 15 }).map((n) => `card${n}`),
    fc.record({ t: ref, m: ref, x: ref }, { requiredKeys: [] })
  );

  it('queues each recording once, skips what the phone holds, keeps to the room, and more room only adds at the end', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.integer({ min: 0, max: 18 }).map((n) => `card${n}`),
          { maxLength: 20 }
        ),
        shard,
        fc.array(fc.tuple(url, fc.boolean()), { maxLength: 10 }),
        fc.nat({ max: 2_000_000 }),
        fc.nat({ max: 2_000_000 }),
        async (ids, clips, holding, room, extra) => {
          const held = new Map<string, { sha256: string }>();
          for (const [u, same] of holding) {
            const owner = Object.values(clips)
              .flatMap((c) => Object.values(c))
              .find((r) => r[0] === u);
            held.set(u, { sha256: same && owner ? owner[1] : '0'.repeat(64) });
          }
          const take = (bytes: number) => [...smartBatches(ids, clips, held, bytes)];
          const batches = take(room);
          const items = batches.flat();
          expect(new Set(items.map((i) => i.url)).size).toBe(items.length);
          for (const b of batches) expect(b.length).toBeGreaterThan(0);
          for (const i of items) expect(held.get(i.url)?.sha256).not.toBe(i.sha256);
          const cost = items.reduce((sum, i) => sum + i.bytes + Math.max(4096, Math.ceil(i.bytes / 10)), 0);
          expect(cost).toBeLessThanOrEqual(room);
          const allowed = new Set(ids.slice(0, SMART_CARDS));
          for (const i of items)
            expect(
              [...allowed].some((id) => Object.values(clips[id] ?? {}).some((r) => r[0] === i.url && r[1] === i.sha256))
            ).toBe(true);
          const bigger = take(room + extra).flat();
          expect(bigger.slice(0, items.length)).toEqual(items);
        }
      ),
      runs(500)
    );
  });
});
