/**
 * What setup needs to email sign-in codes through Resend (decision 0107): the API key, read from a file, and a checked
 * sender address.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { EMAIL_RE } from '../../packages/shared/src/api.ts';

/**
 * What setup needs to email sign-in codes through Resend (decision 0107): an API key, read from a file so it never
 * appears on a command line (npm echoes it) or in a chat, and the address emails come from.
 *
 * Save the key once, right after copying it from Resend (macOS):
 *   mkdir -p ~/.config/fluent && pbpaste > ~/.config/fluent/resend-key && chmod 600 ~/.config/fluent/resend-key
 */
export const RESEND_KEY_FILE = join(homedir(), '.config', 'fluent', 'resend-key');

/** @returns {string} the Resend API key in the file, checked to look like one */
export function resendKey(path = RESEND_KEY_FILE, read = (file) => readFileSync(file, 'utf8')) {
  let key;
  try {
    key = read(path).trim();
  } catch {
    throw new Error(`No Resend API key at ${path}. Copy one from resend.com/api-keys and save it there first.`);
  }
  if (!/^re_[A-Za-z0-9_]{8,}$/.test(key))
    throw new Error(`${path} does not hold a Resend API key (one starts with re_ and is a single line).`);
  return key;
}

/**
 * Why an address cannot send Fluent's emails, or null when it can. Resend sends only from a domain verified in the
 * account; its test address, onboarding@resend.dev, reaches no one but the account's owner, so learners would wait
 * for a code that never comes.
 * @param {string} sender
 */
export function senderProblem(sender) {
  if (!EMAIL_RE.test(sender))
    return `"${sender}" is not a plain email address, such as auth@fluent.example.com (Fluent adds its name).`;
  if (/@(.+\.)?resend\.dev$/i.test(sender))
    return `${sender} is Resend's test address, which delivers only to the Resend account's own inbox. Verify your domain at resend.com/domains and send from an address on it.`;
  return null;
}
