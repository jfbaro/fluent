/** The code field on the code screen: what it takes from text typed, pasted or filled in at once. */

/** Digits in a sign-in code (randomCode in worker/src/crypto.ts) */
export const CODE_LENGTH = 6;

/** Six digits standing alone, or three and three split by a space, a dash or a dot, as the email shows them */
const CODE_IN_TEXT = /(?:^|\D)(\d{3})[\s.\-\u2010-\u2015]?(\d{3})(?!\d)/;

/**
 * The code in text pasted or filled in at once: "482916", "482 916", "482-916", or a line with words and other
 * numbers around it ("Your verification code: 482916. It expires in 10 minutes."). Otherwise, as when digits are typed one
 * by one, the digits in order, at most six (R111).
 */
export function codeFrom(text: string): string {
  const group = CODE_IN_TEXT.exec(text);
  return group ? group[1]! + group[2]! : text.replace(/\D/g, '').slice(0, CODE_LENGTH);
}
