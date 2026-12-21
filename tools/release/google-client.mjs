/**
 * Reads the Google OAuth client for Sign in with Google (decision 0022) for setup, so its secret never appears on a
 * command line.
 */
import { readFileSync } from 'node:fs';

/**
 * The Google OAuth client for Sign in with Google (decision 0022), read so the secret never appears on a command
 * line, where npm echoes it. In order: the client_secret_*.json file Google Cloud downloads (--google-json), the
 * GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables, then the older --google-client-id and
 * --google-secret flags.
 */
export function googleClient(values, env = process.env, read = (path) => readFileSync(path, 'utf8')) {
  let id = values['google-client-id']?.trim() || env.GOOGLE_CLIENT_ID?.trim() || '';
  let secret = values['google-secret']?.trim() || env.GOOGLE_CLIENT_SECRET?.trim() || '';
  if (values['google-json']) {
    const file = JSON.parse(read(values['google-json']));
    const client = file.web ?? file.installed ?? file;
    if (!client.client_id || !client.client_secret) {
      throw new Error(
        `${values['google-json']} has no client_id and client_secret (expected Google's client_secret JSON).`
      );
    }
    id = client.client_id.trim();
    secret = client.client_secret.trim();
  }
  return { id, secret };
}
