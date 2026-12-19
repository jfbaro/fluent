/**
 * Small records kept in localStorage. Nothing here throws: private browsing, a full quota or a damaged value reads as
 * absent and a refused write answers false, so a tap or a launch never fails on a convenience record.
 */

/** The record under `key`, or null when it is missing, unreadable or not JSON */
export function readLocal<T>(key: string): T | null {
  try {
    const text = localStorage.getItem(key);
    return text === null ? null : (JSON.parse(text) as T);
  } catch {
    return null;
  }
}

/** Saves `value` as JSON; false when the browser refused */
export function writeLocal(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeLocal(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to remove from a storage the browser does not offer.
  }
}

/** The keys that start with `prefix` */
export function localKeys(prefix: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(prefix));
  } catch {
    return [];
  }
}
