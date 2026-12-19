#!/usr/bin/env node
/**
 * Sends one sign-in email with a made-up code through Resend, from this computer, to see it in a real inbox and to
 * prove a domain and key work before a site emails codes (decision 0107). No site changes and no code is valid.
 *
 *   npm run email:test -- --to you@example.com --sender auth@fluent.example.com
 *   npm run email:test -- --to you@example.com --sender onboarding@resend.dev --language pt-BR
 *   npm run email:test -- --to you@example.com --sender auth@fluent.example.com --origin https://fluent.example.com
 *
 * --origin adds the OTP-Token header for that address (decision 0147), to see it in the email's original source.
 *
 * Resend's test address, onboarding@resend.dev, works here before any domain is verified, but only to the inbox of
 * the Resend account's owner. The key is read from ~/.config/fluent/resend-key, or --resend-key-file.
 */
import { parseArgs } from 'node:util';
import { INTERFACE_LANGUAGES } from '../../packages/shared/src/api.ts';
import { signInEmail } from '../../worker/src/mail/emails.ts';
import { sendEmail } from '../../worker/src/mail/resend.ts';
import { RESEND_KEY_FILE, resendKey } from './resend-setup.mjs';

const { values } = parseArgs({
  options: {
    to: { type: 'string' },
    sender: { type: 'string' },
    language: { type: 'string', default: 'en' },
    origin: { type: 'string' },
    'resend-key-file': { type: 'string' }
  }
});
if (!values.to || !values.sender) {
  console.error(
    'Usage: npm run email:test -- --to you@example.com --sender auth@your-resend-domain [--language pt-BR] [--origin https://your-app-address]'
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
  await sendEmail(env, { to: values.to, ...signInEmail(values.language, code, values.origin) }, `test/${Date.now()}`);
} catch (error) {
  console.error(`Not sent. ${error.message}`);
  process.exit(1);
}
console.log(`Sent a ${values.language} sign-in email (code ${code}, valid nowhere) from Fluent <${values.sender}>.`);
