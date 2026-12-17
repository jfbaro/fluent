/** What the admin tells the person after an action: a short confirmation that fades, or the error that stopped it */

/** How long a confirmation stays */
const NOTICE_MS = 3500;

export const feedback = $state<{ notice: string; error: string; reload: (() => unknown) | null }>({
  notice: '',
  error: '',
  reload: null
});

/** Shows the error that stopped an action, with a Reload button when the screen can load its data again */
export function showError(text: string, reload: (() => unknown) | null = null): void {
  feedback.error = text;
  feedback.reload = reload;
}

/** Clears the error, as a new section or a new attempt does */
export function clearError(): void {
  showError('');
}

export function flash(text: string): void {
  feedback.notice = text;
  setTimeout(() => {
    if (feedback.notice === text) feedback.notice = '';
  }, NOTICE_MS);
}
