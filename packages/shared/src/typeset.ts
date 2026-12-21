/**
 * Typographic punctuation for display: curly apostrophes and quotes, and a true ellipsis, so published text
 * reads like print ("Let’s", “quoted”). Applied at build time for published text and locally for personal text. Search folds them back
 * (`normalize` in the learner's lib/study/content.ts), so typing a straight apostrophe still finds a curly one.
 */
export function typeset(text: string): string {
  if (!text) return text;
  return text
    .replace(/(\p{L}|\p{N})'(?=\p{L})/gu, '$1\u2019') // don't, Let's, rock'n'roll
    .replace(/(^|[\s([{\u201C\u2014\u2013-])'/gu, '$1\u2018') // opening single quote
    .replace(/'/g, '\u2019') // closing single quote, trailing apostrophe (the workers')
    .replace(/(^|[\s([{\u2018\u2014\u2013-])"/gu, '$1\u201C') // opening double quote
    .replace(/"/g, '\u201D')
    .replace(/\.\.\./g, '\u2026');
}

/** Folds typographic quotes back to plain ones, for matching */
export function plainQuotes(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...');
}

/** A middle dot between facts, with a space on each side; the one before it never breaks, so a dot never starts a line */
export const META_SEPARATOR = '\u00a0\u00b7 ';

/** Facts on one line joined by a middle dot: “Phrasal verbs · Next review in 3 days”. Empty facts are left out (R30) */
export function joinMeta(parts: readonly (string | false | null | undefined)[]): string {
  return parts.filter((part): part is string => typeof part === 'string' && part.trim() !== '').join(META_SEPARATOR);
}

/**
 * A control's label that may take two lines as a last resort: the no-break space between a number and its unit
 * becomes a plain one, so "36 500 jours" can stack as "36 500" over "jours" in a narrow segment. Running text keeps
 * it, so a sentence never ends a line with the number (R41); a thousands separator stays unbreakable.
 */
export function stackable(label: string): string {
  return label.replace(/ (?=\p{L})/gu, ' ');
}
