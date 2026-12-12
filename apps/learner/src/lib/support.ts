/**
 * Support the creator (docs/decisions/0013-support-the-creator.md).
 *
 * A quiet line at the very bottom of Settings opens a short note with a way to leave a tip. It never
 * appears while studying. The line stays hidden until at least one destination below is filled in.
 */
export const SUPPORT = {
  /** Name shown in the note */
  creator: 'Jean',
  /** Pix key (Brazil); shown with a Copy button */
  pixKey: '',
  /** https page that accepts a tip, for example Ko-fi, PayPal or Buy Me a Coffee */
  url: ''
};

export function supportAvailable(): boolean {
  return !!SUPPORT.pixKey || /^https:\/\/\S+$/.test(SUPPORT.url);
}
