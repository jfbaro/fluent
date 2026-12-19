/**
 * Puts text on the clipboard. Answers false where the browser refuses (no permission, no secure context, an
 * old in-app browser), so the screen can show the text to copy by hand instead.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
