/**
 * What an iPhone calls the check that a passkey asks for, or null on any other device (decision 0537). A page is never
 * told which one a phone has, but its screen tells: every iPhone more than twice as tall as it is wide has Face ID, and
 * the others, from the iPhone SE to the iPhone Duo, have Touch ID. An iPad of one shape may have either.
 */
export function appleUnlock(ua: string = navigator.userAgent, size = screen): 'Face ID' | 'Touch ID' | null {
  if (!/iPhone/.test(ua)) return null;
  const { width, height } = size;
  return Math.max(width, height) > 2 * Math.min(width, height) ? 'Face ID' : 'Touch ID';
}
