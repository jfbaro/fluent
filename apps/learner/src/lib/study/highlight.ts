/**
 * Splits an example around the expression so the view can emphasize it. An example rarely repeats the expression
 * word for word: verbs change ("take the plunge", "we took the plunge"; "carry", "carries"), "not" becomes "isn't",
 * and the stand-ins of a dictionary entry ("your", "someone", "a", "be") become other words or none ("kept his
 * cool", "show the new analyst the ropes", "the business is in the black"). Each of those is allowed here (R77).
 */

/** Words that stand for other words: between two words of the expression each allows up to five words, or none */
const STAND_INS = new Set(
  (
    'sb sth someone somebody something someone’s somebody’s something’s sb’s sth’s one’s oneself ' +
    'your yours yourself yourselves you their them themselves its it it’s a an be not doing things people'
  ).split(' ')
);

/** The irregular forms of the verbs the catalog uses: "base:form form|…". Regular forms come from the base. */
const IRREGULAR = new Map(
  (
    'have:has had ’ve ’d ’s|do:does did done|go:goes went gone|take:took taken|make:made|get:got gotten|' +
    'give:gave given|come:came|keep:kept|find:found|hold:held|stand:stood|bring:brought|build:built|run:ran|' +
    'rise:rose risen|strike:struck|shoot:shot|draw:drew drawn|catch:caught|fall:fell fallen|lay:laid|stick:stuck|' +
    'fly:flew flown flies|think:thought|buy:bought|sell:sold|tell:told|say:said|see:saw seen|know:knew known|' +
    'leave:left|lose:lost|meet:met|pay:paid|send:sent|spend:spent|win:won|break:broke broken|drive:drove driven|' +
    'eat:ate eaten|feel:felt|fight:fought|hang:hung|lead:led|mean:meant|ride:rode ridden|seek:sought|' +
    'shake:shook shaken|sink:sank sunk|sit:sat|sleep:slept|speak:spoke spoken|spin:spun|steal:stole stolen|' +
    'sweep:swept|swim:swam swum|swing:swung|teach:taught|tear:tore torn|throw:threw thrown|wake:woke woken|' +
    'wear:wore worn|write:wrote written|bite:bit bitten|blow:blew blown|begin:began begun|bear:bore borne|' +
    'bend:bent|bleed:bled|dig:dug|feed:fed|freeze:froze frozen|grind:ground|grow:grew grown|hide:hid hidden|' +
    'slide:slid|light:lit|lend:lent|deal:dealt|creep:crept|wind:wound|drink:drank drunk|tie:tying|die:dying|' +
    'lie:lying lain|is:was are were ’s ’re|can:could|will:would|string:strung|overcome:overcame|hamstring:hamstrung|drip-feed:drip-fed'
  )
    .split('|')
    .map((entry) => {
      const [base, forms = ''] = entry.split(':');
      return [base, forms.split(' ')] as const;
    })
);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Either apostrophe: the catalog and learners type both */
const apostrophes = (s: string) => escape(s).replace(/['’]/g, "['’]");
/** A particle that can sit after the object: "take apart", "took the proposed architecture apart" */
const PARTICLES = new Set(
  'apart along aside away back down forward in into off on out over through together up as'.split(' ')
);
/** Between two words of the expression: spaces or punctuation, and up to n more words */
const gap = (n: number) => `[\\s\\-,;:/]+(?:[\\w'’\\-]+[\\s\\-,;:/]+){0,${n}}?`;
const END = '(?![\\w])';

/** A word and its regular forms: act, acts, acted, acting; cut, cutting; carry, carries; take, taking */
function regular(w: string): string {
  // dry, dries, dried, drying
  if (w.length <= 3 && /[^aeiou]y$/i.test(w)) return `${apostrophes(w.slice(0, -1))}(?:y|ies|ied|ying)${END}`;
  if (w.length <= 3) return `${apostrophes(w)}(?:s|es|ed|d|ing|[bdgklmnprt](?:ed|ing))?${END}`;
  const stem = w.replace(/(?:ies|es|e|s|y)$/i, '');
  return `${apostrophes(stem.length >= 3 ? stem : w)}[\\w'’]*`;
}

function word(w: string): string {
  // "doesn't", "can't": any word that ends in n't
  if (w === 'vs') return 'vs[.]?';
  if (/n['’]t$/i.test(w)) return `\\w+n['’]t${END}`;
  const forms = IRREGULAR.get(w.toLowerCase());
  if (!forms) return regular(w);
  // A contraction ("'ve", "'s") starts inside a word, after its letters
  const irregular = forms.map((f) => (/^['’]/.test(f) ? `\\w*${apostrophes(f)}` : apostrophes(f)));
  return `(?:${regular(w)}|(?:${irregular.join('|')})${END})`;
}

function find(example: string, term: string): { before: string; match: string; after: string } | null {
  // "not so much ... as ...": the dots stand for any words, and every word around them is part of the expression
  const dotted = term.includes('...');
  const words = term
    .replaceAll('...', ' … ')
    .replace(/[?!.,;:"“”](?=\s|$)/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  // "It" stands in only before another word: "call it off", but "nail it" keeps its "it"
  const tokens = words.map((w, i) =>
    w === '…' ||
    (!dotted && STAND_INS.has(w.toLowerCase().replace(/'/g, '’')) && (w.toLowerCase() !== 'it' || i < words.length - 1))
      ? null
      : w
  );
  // Stand-ins at either end are left out: the expression is what is around them.
  while (tokens.length && tokens[0] === null) tokens.shift();
  while (tokens.length && tokens.at(-1) === null) tokens.pop();
  if (!tokens.length) return null;
  let pattern = '';
  let wide = false;
  for (const w of tokens) {
    if (w === null) wide = true;
    else {
      pattern += (pattern ? gap(wide || PARTICLES.has(w.toLowerCase()) ? 5 : 3) : '') + word(w);
      wide = false;
    }
  }
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp -- every word is escaped above
  const re = new RegExp(`(?<![\\w'’])${pattern}`, 'gi');
  let m = re.exec(example);
  if (!m) return null;
  // The first match can start too early ("the last step, the penny dropped"): take a later one that ends no later.
  let start = m.index;
  let end = start + m[0].length;
  for (re.lastIndex = start + 1; (m = re.exec(example)) && m.index < end; re.lastIndex = m.index + 1)
    if (m.index + m[0].length <= end) [start, end] = [m.index, m.index + m[0].length];
  return { before: example.slice(0, start), match: example.slice(start, end), after: example.slice(end) };
}

/** The catalog sometimes illustrates a related form or a different object (0223). */
const ALTERNATIVES = new Map([
  ['sunset a product', 'sunset the legacy integration'],
  ['socialize an idea', 'socialize the proposal'],
  ['shoehorn something in', 'shoehorn something into'],
  ['three lines of defense', 'third line of defense'],
  ['vesting', 'vest'],
  ['dotted-line reporting', 'dotted line'],
  ['get egg on your face', 'egg on your face'],
  ['have leverage', 'leverage'],
  ['go cold turkey', 'cold turkey']
]);

export function highlight(example: string, term: string): { before: string; match: string; after: string } | null {
  if (!example || !term) return null;
  // "warehouse management system (WMS)": the example may use either the words or the letters
  const short = /\(([^)]*)\)/.exec(term)?.[1];
  const alternate = short ?? ALTERNATIVES.get(term);
  return find(example, term.replace(/\(.*?\)/g, ' ')) ?? (alternate ? find(example, alternate) : null);
}
