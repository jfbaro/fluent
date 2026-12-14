/**
 * What Listen says and plays, in order (decisions 0051 and 0071). Pure: the same list, settings and position always
 * give the same script, so a test can read it like a transcript. The cue IDs are those of
 * content/audio/listen-prompts.csv.
 *
 * A track is one expression: a soft cue, the English expression, a silent wait to recall its meaning, a reveal cue,
 * the meaning in the learner's Meaning language, the English example and the expression once more. Guided adds
 * short spoken guides; Minimal lets sounds carry the sequence. Between tracks: an occasional bridge or landmark. A
 * script covers a block of the playlist; the block that ends a pass closes it.
 */

import { THINK_CHOICES, type Guidance, type ThinkSeconds } from './listen-choices.ts';

/** The five sounds Listen uses; `think` from the sound briefs stays off (listen-sounds.ts) */
export type SoundId = 'open' | 'new' | 'reveal' | 'example' | 'finish';

/** Where a moment of the session belongs, for the screen: what to show and which controls apply */
export type Phase = 'opening' | 'lead' | 'term' | 'think' | 'meaning' | 'example' | 'repeat' | 'closing';

export type Piece =
  | { kind: 'sound'; sound: SoundId; phase: Phase }
  | { kind: 'cue'; cue: string; phase: Phase }
  | { kind: 'clip'; slot: 'term' | 'meaning' | 'example'; card: string; phase: Phase }
  /** The silent wait to recall: real seconds, the same at every speed */
  | { kind: 'think'; seconds: ThinkSeconds; phase: 'think' }
  /** A short pause between clauses, in recording time (it slows down with the speech) */
  | { kind: 'beat'; ms: number; phase: Phase };

export interface TrackScript {
  /** Position in the whole list, from 0 */
  index: number;
  card: string;
  pieces: Piece[];
}

export interface Script {
  opening: Piece[];
  tracks: TrackScript[];
  closing: Piece[];
}

/** Opening lines a session can start with; at most one, never stacked (handoff 6.1, 6.4) */
export type Opening =
  'welcome' | 'none' | 'resume.interrupted' | 'resume.session' | 'resume.restart' | 'resume.retry' | 'resume.replay';

export interface ScriptInput {
  /** The pass, in playing order */
  cards: readonly string[];
  /** Index of the first track to play */
  from: number;
  /** Index after the last track of this block; the pass closes when it is the end of `cards` */
  to: number;
  guidance: Guidance;
  think: ThinkSeconds;
  opening: Opening;
  /** A changed wait not yet announced: said once before the first track of this script */
  announceWait: boolean;
  /** Expressions heard in full this session, plus every track this script plays to its end; null if unknown */
  heardAtEnd: number | null;
  /** Landmarks already said in this pass */
  said: ReadonlySet<string>;
  /** Variety: picks where the bridge rotation starts */
  seed: number;
  /** Whether a recording of a cue exists; a missing one is replaced by its sibling or left out */
  has: (cue: string) => boolean;
}

// Pauses between pieces, in recording milliseconds. About 180 ms between clauses, 450 ms after the repeat.
export const GAP = { afterSound: 90, afterReveal: 120, clause: 180, sentence: 260, lead: 320, tail: 450 } as const;

const BRIDGES = [
  'bridge.next',
  'bridge.remember',
  'bridge.again',
  'bridge.listen',
  'bridge.meaning',
  'bridge.keepGoing',
  'bridge.recall'
] as const;
/** Recorded session summaries: "In this session, you heard N expressions in English." */
export const SUMMARY_MAX = 30;

/** The wait announcement for a number of seconds */
export const waitCue = (seconds: ThinkSeconds) => `wait.${seconds}`;

/**
 * The landmark before each position (1-based) of a pass, or none. Highest priority first: the last expression, three
 * left, five left. Two landmarks are never next to each other; the higher priority one stays. The pass plays the
 * hardest first and may hold hundreds, so "halfway" and "now for the hardest ones" are not said (decision 0071).
 */
export function landmarks(size: number): (string | null)[] {
  const at: (string | null)[] = Array.from({ length: size + 1 }, () => null);
  const candidates: [number, string][] = [];
  if (size >= 3) candidates.push([size, 'progress.last']);
  if (size >= 7) candidates.push([size - 2, 'progress.three']);
  if (size >= 12) candidates.push([size - 4, 'progress.five']);
  for (const [pos, cue] of candidates) {
    if (pos < 2 || at[pos] || at[pos - 1] || at[pos + 1]) continue;
    at[pos] = cue;
  }
  return at;
}

function pick(options: readonly string[], start: number, has: (cue: string) => boolean): string | null {
  for (let k = 0; k < options.length; k++) {
    const cue = options[(start + k) % options.length]!;
    if (has(cue)) return cue;
  }
  return null;
}

/** What is said before a track: a changed wait, a landmark, a bridge, or nothing (handoff 6.3) */
function leadIn(input: ScriptInput, index: number, first: boolean, marks: (string | null)[]): string | null {
  const { cards, guidance, has } = input;
  const size = cards.length;
  const pos = index + 1;
  if (first && input.announceWait) return has(waitCue(input.think)) ? waitCue(input.think) : null;
  // No bridge on the first expression or straight after a jump.
  if (first || pos === 1) return null;
  if (guidance === 'minimal') {
    return size >= 8 && pos === Math.floor(size / 2) + 1 ? pick(BRIDGES, input.seed + pos, has) : null;
  }
  const mark = marks[pos];
  if (mark && !input.said.has(mark) && has(mark)) return mark;
  return pos % 2 === 0 ? pick(BRIDGES, input.seed + pos / 2 - 1, has) : null;
}

/** The spoken guide of a moment in Guided, alternating its A and B wording from one track to the next */
function guide(name: 'meaning' | 'example' | 'repeat', index: number, has: (cue: string) => boolean): string | null {
  const [a, b] = [`guide.${name}A`, `guide.${name}B`];
  return index % 2 === 0 ? (has(a) ? a : has(b) ? b : null) : has(b) ? b : has(a) ? a : null;
}

function trackPieces(input: ScriptInput, index: number, first: boolean, marks: (string | null)[]): Piece[] {
  const card = input.cards[index]!;
  const guided = input.guidance === 'guided';
  const out: Piece[] = [];
  const lead = leadIn(input, index, first, marks);
  if (lead) out.push({ kind: 'cue', cue: lead, phase: 'lead' }, { kind: 'beat', ms: GAP.lead, phase: 'lead' });
  out.push(
    { kind: 'sound', sound: 'new', phase: 'term' },
    { kind: 'beat', ms: GAP.afterSound, phase: 'term' },
    { kind: 'clip', slot: 'term', card, phase: 'term' },
    { kind: 'think', seconds: input.think, phase: 'think' },
    { kind: 'sound', sound: 'reveal', phase: 'meaning' },
    { kind: 'beat', ms: GAP.afterReveal, phase: 'meaning' }
  );
  const meaningGuide = guided ? guide('meaning', index, input.has) : null;
  if (meaningGuide)
    out.push({ kind: 'cue', cue: meaningGuide, phase: 'meaning' }, { kind: 'beat', ms: GAP.clause, phase: 'meaning' });
  out.push(
    { kind: 'clip', slot: 'meaning', card, phase: 'meaning' },
    { kind: 'beat', ms: GAP.sentence, phase: 'meaning' }
  );
  const exampleGuide = guided ? guide('example', index, input.has) : null;
  if (exampleGuide) out.push({ kind: 'cue', cue: exampleGuide, phase: 'example' });
  else out.push({ kind: 'sound', sound: 'example', phase: 'example' });
  out.push(
    { kind: 'beat', ms: exampleGuide ? GAP.clause : GAP.afterReveal, phase: 'example' },
    { kind: 'clip', slot: 'example', card, phase: 'example' },
    { kind: 'beat', ms: GAP.sentence, phase: 'example' }
  );
  const repeatGuide = guided ? guide('repeat', index, input.has) : null;
  if (repeatGuide) out.push({ kind: 'cue', cue: repeatGuide, phase: 'repeat' });
  out.push(
    { kind: 'beat', ms: repeatGuide ? GAP.clause : GAP.sentence, phase: 'repeat' },
    { kind: 'clip', slot: 'term', card, phase: 'repeat' },
    { kind: 'beat', ms: GAP.tail, phase: 'repeat' }
  );
  return out;
}

function openingPieces(input: ScriptInput): Piece[] {
  const { opening, guidance, has } = input;
  if (opening === 'none') return [];
  const lines: string[] = [];
  if (opening === 'welcome') {
    if (guidance === 'guided') {
      lines.push(
        // The pass plays the hardest first, so "we'll save the hardest ones for last" is not said (0071).
        input.cards.length === 1 ? 'intro.single' : 'intro.focus',
        'instruction.recall',
        'instruction.sequence',
        'instruction.handsFree',
        waitCue(input.think)
      );
    } else {
      lines.push('intro.short');
      if (input.announceWait) lines.push(waitCue(input.think));
    }
  } else {
    lines.push(opening);
    // A new playthrough in Guided says the wait once, as a first start does.
    if (guidance === 'guided' && (opening === 'resume.replay' || opening === 'resume.restart'))
      lines.push(waitCue(input.think));
    else if (input.announceWait) lines.push(waitCue(input.think));
  }
  const out: Piece[] = [];
  if (opening === 'welcome' || opening === 'resume.replay' || opening === 'resume.restart')
    out.push({ kind: 'sound', sound: 'open', phase: 'opening' }, { kind: 'beat', ms: GAP.lead, phase: 'opening' });
  for (const cue of lines.filter(has))
    out.push({ kind: 'cue', cue, phase: 'opening' }, { kind: 'beat', ms: GAP.sentence, phase: 'opening' });
  if (out.length) out.push({ kind: 'beat', ms: GAP.lead, phase: 'opening' });
  return out;
}

/**
 * What is said at the end of a pass, before the next one begins: how many expressions this session heard, when it is
 * known and recorded (1 to 30). No goodbye: Listen goes on with the next pass (decision 0071).
 */
export function closingCues(heard: number | null, has: (cue: string) => boolean): string[] {
  const summary = heard !== null && heard >= 1 && heard <= SUMMARY_MAX ? `summary.${heard}` : null;
  return summary && has(summary) ? [summary] : [];
}

/** The script of one block of the pass: its tracks from `from` to `to`, and the end of the pass if it is there */
export function buildScript(input: ScriptInput): Script {
  // Opening lines replace the first track's announcement, so the wait is never said twice in a row.
  const opening = openingPieces(input);
  const announced = opening.some((p) => p.kind === 'cue' && p.cue.startsWith('wait.'));
  const marks = landmarks(input.cards.length);
  const rest = { ...input, announceWait: input.announceWait && !announced };
  const tracks: TrackScript[] = [];
  const to = Math.min(input.to, input.cards.length);
  for (let index = input.from; index < to; index++) {
    tracks.push({ index, card: input.cards[index]!, pieces: trackPieces(rest, index, index === input.from, marks) });
  }
  const closing: Piece[] = [];
  if (to === input.cards.length) {
    for (const cue of closingCues(input.heardAtEnd, input.has))
      closing.push({ kind: 'cue', cue, phase: 'closing' }, { kind: 'beat', ms: GAP.sentence, phase: 'closing' });
    closing.push(
      { kind: 'sound', sound: 'finish', phase: 'closing' },
      { kind: 'beat', ms: GAP.lead, phase: 'closing' }
    );
  }
  return { opening, tracks, closing };
}

/** "Replay instructions" from the player's options: how it works and the current wait, no claim about order */
export function instructions(think: ThinkSeconds, has: (cue: string) => boolean): Piece[] {
  const cues = [
    'instruction.how',
    'instruction.inEnglish',
    'instruction.recall',
    'instruction.sequence',
    'instruction.handsFree',
    waitCue(think)
  ].filter(has);
  return cues.flatMap((cue): Piece[] => [
    { kind: 'cue', cue, phase: 'opening' },
    { kind: 'beat', ms: GAP.sentence, phase: 'opening' }
  ]);
}

/**
 * Recorded for the ten-expression list of decision 0050 and no longer said by a pass (decision 0071): the hello before
 * the welcome, "the hardest come last", the halfway and hardest landmarks and the goodbyes. They stay in the recording
 * script and the published indexes, so this change needs no new recordings and no new download.
 */
const RETIRED_CUES = [
  'intro.hello',
  'intro.order',
  'progress.half',
  'progress.hardest',
  'close.company',
  'close.soon',
  'close.practice',
  'close.anytime',
  'close.generic'
];

/** Every cue of the recording script, content/audio/listen-prompts.csv: what the release tools publish */
export function allCues(): string[] {
  return [...spokenCues(), ...RETIRED_CUES];
}

/** Every cue a pass in this language may say, fetched as one set so the requests never reveal the list */
export function spokenCues(): string[] {
  return [
    'intro.focus',
    'intro.short',
    'intro.single',
    'instruction.recall',
    'instruction.sequence',
    'instruction.handsFree',
    'instruction.how',
    'instruction.inEnglish',
    ...THINK_CHOICES.map(waitCue),
    ...BRIDGES,
    'guide.meaningA',
    'guide.meaningB',
    'guide.exampleA',
    'guide.exampleB',
    'guide.repeatA',
    'guide.repeatB',
    'progress.five',
    'progress.three',
    'progress.last',
    'resume.interrupted',
    'resume.session',
    'resume.restart',
    'resume.retry',
    'resume.replay',
    ...Array.from({ length: SUMMARY_MAX }, (_, i) => `summary.${i + 1}`)
  ];
}
