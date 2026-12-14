#!/usr/bin/env node
/**
 * Sends one sign-in email with a made-up code through Resend, from this computer, to see it in a real inbox and to
 * prove a domain and key work before a site emails codes (decision 0107). No site changes and no code is valid.
 *
 *   npm run email:test -- --to you@example.com --sender login@fluent.example.com
 *   npm run email:test -- --to you@example.com --sender onboarding@resend.dev --language pt-BR
 *
 * Resend's test address, onboarding@resend.dev, works here before any domain is verified, but only to the inbox of
 * the Resend account's owner. The key is read from ~/.config/fluent/resend-key, or --resend-key-file.
 */
import { parseArgs } from 'node:util';
import { INTERFACE_LANGUAGES } from '../../packages/shared/src/api.ts';
import { signInEmail } from '../../worker/src/emails.ts';
import { sendEmail } from '../../worker/src/resend.ts';
import { RESEND_KEY_FILE, resendKey } from './resend-setup.mjs';

const { values } = parseArgs({
  options: {
    to: { type: 'string' },
    sender: { type: 'string' },
    language: { type: 'string', default: 'en' },
    'resend-key-file': { type: 'string' }
  }
});
if (!values.to || !values.sender) {
  console.error(
    'Usage: npm run email:test -- --to you@example.com --sender login@your-resend-domain [--language pt-BR]'
  );
  process.exit(1);
}
if (!INTERFACE_LANGUAGES.includes(values.language)) {
  console.error(`--language is one of ${INTERFACE_LANGUAGES.join(', ')}.`);
  process.exit(1);
}
const env = { RESEND_API_KEY: resendKey(values['resend-key-file'] ?? RESEND_KEY_FILE), SENDER_EMAIL: values.sender };
const code = String(Math.floor(100000 + Math.random() * 900000));
try {
  await sendEmail(env, { to: values.to, ...signInEmail(values.language, code) }, `test/${Date.now()}`);
} catch (error) {
  console.error(`Not sent. ${error.message}`);
  process.exit(1);
}
console.log(`Sent a ${values.language} sign-in email (code ${code}, valid nowhere) from Fluent <${values.sender}>.`);
