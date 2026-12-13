/** What the admin tells the person after an action: a short confirmation that fades, or the error that stopped it */

/** How long a confirmation stays */
const NOTICE_MS = 3500;

export const feedback = $state({ notice: '', error: '' });

export function flash(text: string): void {
  feedback.notice = text;
  setTimeout(() => {
    if (feedback.notice === text) feedback.notice = '';
  }, NOTICE_MS);
}
