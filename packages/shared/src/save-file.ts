/**
 * Saves a file the app made (a backup, a usage export) through the browser's own download, for the learner and the
 * admin alike. The address stays valid long enough for a slow browser to start the download.
 */

/** How long the file's temporary address stays valid after the download starts */
const KEEP_ADDRESS_MS = 60_000;

/** Starts the browser's download of `blob` under `name` */
export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), KEEP_ADDRESS_MS);
}
