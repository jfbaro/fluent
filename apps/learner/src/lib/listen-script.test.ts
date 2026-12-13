import { describe, expect, it } from 'vitest';
import { addHeard, HeardSpans } from './listen-count.ts';
import { allCues, buildScript, closingCues, landmarks, type Piece, type ScriptInput } from './listen-script.ts';
import { layout, phaseAt, secondsToMeaning, seconds, trackAt } from './listen-timeline.ts';
import { synthesize } from './listen-sounds.ts';

const everything = () => true;
const list = (n: number) => Array.from({ length: n }, (_, i) => `c${i + 1}`);

function input(over: Partial<ScriptInput> = {}): ScriptInput {
  const cards = over.cards ?? list(10);
  return {
    cards,
    from: 0,
    guidance: 'guided',
    think: 10,
    opening: 'welcome',
    announceWait: false,
    heardAtEnd: cards.length,
    skipped: false,
    said: new Set(),
    seed: 0,
    has: everything,
    ...over
  };
}

const cuesOf = (pieces: Piece[]) => pieces.filter((p) => p.kind === 'cue').map((p) => (p as { cue: string }).cue);
const leads = (i: ScriptInput) =>
  buildScript(i).tracks.map((t) => cuesOf(t.pieces.filter((p) => p.phase === 'lead'))[0] ?? null);

describe('Listen narration (A04, A06)', () => {
  it('opens a Guided list with the whole introduction and the wait, once', () => {
    const s = buildScript(input());
    expect(cuesOf(s.opening)).toEqual([
      'intro.focus',
      'intro.order',
      'instruction.recall',
      'instruction.sequence',
      'instruction.handsFree',
      'wait.10'
    ]);
    expect(s.opening[0]).toMatchObject({ kind: 'sound', sound: 'open' });
  });

  it('makes no claim about order for one expression', () => {
    const s = buildScript(input({ cards: ['only'] }));
    expect(cuesOf(s.opening)).toEqual([
      'intro.single',
      'instruction.recall',
      'instruction.sequence',
      'instruction.handsFree',
      'wait.10'
    ]);
  });

  it('keeps Minimal short, and says the wait only when it changed', () => {
    expect(cuesOf(buildScript(input({ guidance: 'minimal' })).opening)).toEqual(['intro.short']);
    expect(cuesOf(buildScript(input({ guidance: 'minimal', announceWait: true, think: 5 })).opening)).toEqual([
      'intro.short',
      'wait.5'
    ]);
  });

  it('places bridges and landmarks on a Guided list of ten as the handoff describes', () => {
    const l = leads(input({ seed: 3 }));
    expect(l.map((c) => c?.split('.')[0] ?? null)).toEqual([
      null,
      'bridge',
      null,
      'bridge',
      null,
      'progress',
      null,
      'progress',
      null,
      'progress'
    ]);
    expect([l[5], l[7], l[9]]).toEqual(['progress.half', 'progress.three', 'progress.last']);
    expect(l[1]).not.toEqual(l[3]);
  });

  it('never puts two landmarks next to each other: the last expression and three left win', () => {
    expect(landmarks(8)).toEqual([null, null, null, null, null, null, 'progress.three', null, 'progress.last']);
    expect(landmarks(6)).toEqual([null, null, null, null, 'progress.half', null, 'progress.last']);
    expect(landmarks(2)).toEqual([null, null, null]);
  });

  it('uses sounds alone in Minimal, with one bridge at the middle of a long list', () => {
    const l = leads(input({ guidance: 'minimal' }));
    expect(l.filter(Boolean)).toHaveLength(1);
    expect(l[5]).toMatch(/^bridge\./);
    expect(leads(input({ guidance: 'minimal', cards: list(6) })).filter(Boolean)).toHaveLength(0);
  });

  it('starts quietly after a jump, says a changed wait there once, and never repeats a landmark', () => {
    const jumped = input({ from: 5, opening: 'none', skipped: true });
    expect(leads(jumped)[0]).toBeNull();
    expect(leads(jumped).filter((c) => c === 'progress.half')).toEqual([]);
    expect(leads(input({ from: 5, opening: 'none', announceWait: true, think: 15 }))[0]).toBe('wait.15');
    expect(leads(input({ from: 4, opening: 'none', said: new Set(['progress.half']) }))[1]).not.toBe('progress.half');
  });

  it('alternates the A and B guides and replaces a missing recording with its sibling', () => {
    const s = buildScript(input());
    expect(cuesOf(s.tracks[0]!.pieces)).toEqual(['guide.meaningA', 'guide.exampleA', 'guide.repeatA']);
    expect(cuesOf(s.tracks[1]!.pieces).slice(-3)).toEqual(['guide.meaningB', 'guide.exampleB', 'guide.repeatB']);
    const noA = buildScript(input({ has: (c) => !c.endsWith('A') }));
    expect(cuesOf(noA.tracks[0]!.pieces)).toEqual(['guide.meaningB', 'guide.exampleB', 'guide.repeatB']);
  });

  it('plays a Minimal track as sounds and recordings only', () => {
    const s = buildScript(input({ guidance: 'minimal' }));
    const parts = s.tracks[2]!.pieces.filter((p) => p.kind !== 'beat');
    expect(parts.map((p) => (p.kind === 'clip' ? p.slot : p.kind === 'sound' ? `sound.${p.sound}` : p.kind))).toEqual([
      'sound.new',
      'term',
      'think',
      'sound.reveal',
      'meaning',
      'sound.example',
      'example',
      'term'
    ]);
  });

  it('lists the 71 narration cues of the recording script', () => {
    expect(new Set(allCues()).size).toBe(71);
  });
});

describe('closing (A08)', () => {
  it('says the summary for 1 to 30 and the generic goodbye otherwise, in every language', () => {
    for (const n of [1, 2, 10, 21, 22, 30]) expect(closingCues(n, 0, everything)[0]).toBe(`summary.${n}`);
    for (const n of [0, 31, null]) expect(closingCues(n, 0, everything)).toEqual(['close.generic']);
    expect(closingCues(2, 0, everything)[1]).toMatch(/^close\.(company|soon|practice|anytime)$/);
    expect(closingCues(2, 0, (c) => c !== 'summary.2')).toEqual(['close.generic']);
  });

  it('ends every natural finish with exactly one goodbye and the finish sound', () => {
    const s = buildScript(input({ heardAtEnd: 3 }));
    expect(cuesOf(s.closing)).toHaveLength(2);
    expect(s.closing.at(-1)).toMatchObject({ kind: 'sound', sound: 'finish' });
  });
});

const SR = 24_000;
/** Recordings of fixed lengths: the expression 0.8 s, the meaning 2 s, the example 1.5 s, cues 0.6 s */
const lengths = (p: Piece) =>
  p.kind === 'clip'
    ? { term: 0.8, meaning: 2, example: 1.5 }[p.slot] * SR
    : p.kind === 'sound'
      ? synthesize(p.sound, SR).length
      : 0.6 * SR;

describe('timeline (A01, A02)', () => {
  it('keeps every wait exact in real time, at each speed and in both modes', () => {
    for (const guidance of ['guided', 'minimal'] as const)
      for (const think of [5, 10, 15] as const)
        for (const rate of [0.5, 0.75, 1]) {
          const tl = layout(buildScript(input({ guidance, think })), lengths, rate, SR);
          for (const t of tl.tracks) {
            const termEnd = tl.placed.find((p) => p.start === t.think)!;
            expect(termEnd.piece.kind).toBe('think');
            // The wait starts on the expression's last sample and ends where the reveal cue starts.
            expect(tl.placed.find((p) => p.end === t.think)!.piece).toMatchObject({ kind: 'clip', slot: 'term' });
            expect(tl.placed.find((p) => p.start === t.reveal)!.piece).toMatchObject({ sound: 'reveal' });
            expect((t.reveal - t.think) / SR / rate).toBeCloseTo(think, 4);
          }
        }
  });

  it('counts down in whole real seconds and never shows zero', () => {
    const tl = layout(buildScript(input({ think: 10 })), lengths, 0.75, SR);
    const t = tl.tracks[2]!;
    expect(secondsToMeaning(tl, t, t.think)).toBe(10);
    expect(secondsToMeaning(tl, t, t.think + 3 * 0.75 * SR)).toBe(7);
    expect(secondsToMeaning(tl, t, t.reveal - 1)).toBe(1);
    expect(secondsToMeaning(tl, t, t.reveal)).toBeNull();
    expect(phaseAt(tl, t.reveal)).toBe('meaning');
    expect(trackAt(tl, t.cue)).toBe(2);
  });

  it('speech slows with the speed, the wait does not', () => {
    const at1 = seconds(layout(buildScript(input({ think: 10, cards: ['a'] })), lengths, 1, SR));
    const at05 = seconds(layout(buildScript(input({ think: 10, cards: ['a'] })), lengths, 0.5, SR));
    expect(at05 - 10).toBeCloseTo(2 * (at1 - 10), 3);
  });
});

describe('heard expressions (A07)', () => {
  const tl = layout(buildScript(input({ cards: ['B', 'A', 'C'], heardAtEnd: null })), lengths, 1, SR);
  const [b, a, c] = tl.tracks as [(typeof tl.tracks)[0], (typeof tl.tracks)[0], (typeof tl.tracks)[0]];

  it('counts A only when B was skipped part way', () => {
    const spans = new HeardSpans();
    spans.begin(b.cue);
    spans.reach(b.reveal + SR);
    spans.cut();
    spans.begin(a.cue);
    spans.reach(a.end);
    const heard = new Set<string>();
    addHeard(heard, tl.tracks, spans.list(), SR);
    expect([...heard]).toEqual(['A']);
    // Hearing A again leaves one.
    spans.cut();
    spans.begin(a.cue);
    spans.reach(a.end);
    addHeard(heard, tl.tracks, spans.list(), SR);
    expect(heard.size).toBe(1);
  });

  it('still counts a track whose silent wait was skipped with Hear meaning now', () => {
    const spans = new HeardSpans();
    spans.begin(c.cue);
    spans.reach(c.think + SR);
    spans.cut();
    spans.begin(c.reveal);
    spans.reach(c.end);
    const heard = new Set<string>(['A']);
    addHeard(heard, tl.tracks, spans.list(), SR);
    expect(heard).toEqual(new Set(['A', 'C']));
  });

  it('does not count speech that was skipped', () => {
    const spans = new HeardSpans();
    spans.begin(a.cue);
    spans.reach(a.speech[1]![0] + SR / 2);
    spans.cut();
    spans.begin(a.speech[2]![0]);
    spans.reach(a.end);
    const heard = new Set<string>();
    addHeard(heard, tl.tracks, spans.list(), SR);
    expect(heard.size).toBe(0);
  });
});

describe('sounds', () => {
  it('are short, quiet, start and end in silence, and differ from each other', () => {
    const made = (['open', 'new', 'reveal', 'example', 'finish'] as const).map((id) => synthesize(id, SR));
    for (const s of made) {
      expect(s.length).toBeLessThanOrEqual(0.5 * SR);
      expect(Math.max(...s.map(Math.abs))).toBeLessThanOrEqual(0.31);
      expect(Math.abs(s[0]!)).toBeLessThan(0.05);
      expect(Math.abs(s.at(-1)!)).toBeLessThan(0.001);
    }
    expect(new Set(made.map((s) => s.length)).size).toBe(5);
    expect(synthesize('new', SR)).toEqual(synthesize('new', SR));
  });
});
