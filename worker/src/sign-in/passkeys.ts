/**
 * Passkeys (decisions 0534 and 0535): a person signs in with a key their phone or password manager keeps, instead of a code or
 * Google. The key is made by a signed-in account that proved itself in the last ten minutes, and opens only the app
 * and the account it was made for. SimpleWebAuthn checks each answer: the exact origin, this site's name, the
 * signature, the use count and that the device verified the person. What is ours is around it: each question is asked
 * once, for five minutes, and the answer must come from the account and the app it was asked for.
 */
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Passkey, PasskeyList } from '@fluent/shared/api';
import { fromBase64Url, toBase64Url } from '@fluent/shared/bytes';
import { HOUR_MS, MINUTE_MS } from '@fluent/shared/time';
import { hmac, sha256Hex } from '../crypto.ts';
import type { Env, User } from '../env.ts';
import { afterAnswer, HttpError, json, readJson } from '../http.ts';
import { sendToStore } from '../learner-store/store-client.ts';
import { recordEvent } from '../operations/audit.ts';
import { publicOrigin } from '../release/learner-page.ts';
import { signedIn } from './auth.ts';
import { countEvent, exceededLimit, limitsApply, signInNetwork } from './protection.ts';

/** The library that checks the answers, started by the first passkey request and never by another one (decision 0536) */
const webauthn = () => import('./webauthn.ts');

/** The app a key opens: one made for the learner app never opens Admin */
type Profile = 'learner' | 'admin';

const CHALLENGE_TTL_MS = 5 * MINUTE_MS;
/** How recently the account must have signed in to make or remove a key */
export const CONFIRM_MS = 10 * MINUTE_MS;
/** Keys one account can keep for each app */
const MOST_KEYS = 10;
/** Questions one network can ask in an hour, and changes one account can make */
const PASSKEYS_PER_NETWORK_HOUR = 60;
const CHANGES_PER_ACCOUNT_HOUR = 30;
/** ES256, which every phone makes, and RS256, for older Windows computers */
const ALGORITHMS = [-7, -257];

/** How a session opened with each app's key is known */
const VIA = { learner: 'passkey', admin: 'admin-passkey' } as const;

/** What a key's maker calls itself, by its public model number: github.com/passkeydeveloper/passkey-authenticator-aaguids */
const MAKERS: Record<string, string> = {
  'fbfc3007-154e-4ecc-8c0b-6e020557d7bd': 'Apple Passwords',
  'dd4ec289-e01d-41c9-bb89-70fa845d4bf2': 'iCloud Keychain',
  'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Google Password Manager',
  'adce0002-35bc-c60a-648b-0b25f1f05503': 'Chrome',
  '53414d53-554e-4700-0000-000000000000': 'Samsung Pass',
  '08987058-cadc-4b81-b6e1-30de50dcbe96': 'Windows Hello',
  '9ddd1817-af5a-4672-a2b9-3e3dd95000a9': 'Windows Hello',
  '6028b017-b1d4-4c02-b4b3-afcdafc96bb2': 'Windows Hello',
  'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
  'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden'
};

/**
 * The name this site's keys are made for, its own host, or null where a key cannot be made: an address other than the
 * one the site is known by, or one without a name, as 127.0.0.1. Staging and production have different hosts and
 * databases, so a key of one never opens the other.
 */
export function passkeySite(env: Env, url: URL): string | null {
  const named = publicOrigin(env);
  if (named) return url.origin === named ? url.hostname : null;
  if (url.hostname === 'localhost') return url.hostname;
  return url.protocol === 'https:' && /[a-z]$/i.test(url.hostname) ? url.hostname : null;
}

function siteOf(env: Env, url: URL): string {
  const site = passkeySite(env, url);
  if (!site) throw new HttpError(404, 'NOT_FOUND');
  return site;
}

/** What a phone files the key under: the same for every key of one account in one app, and it says nothing about them */
async function handleOf(userId: string, profile: Profile): Promise<Uint8Array<ArrayBuffer>> {
  return new TextEncoder().encode((await sha256Hex(`fluent:${profile}:${userId}`)).slice(0, 32));
}

const macOf = (env: Env, challenge: string) => hmac(env.OTP_PEPPER, `passkey:${challenge}`);

/** Keeps the question's fingerprint until its answer comes, or for five minutes */
async function ask(env: Env, challenge: string, profile: Profile, userId: string | null, now: number): Promise<void> {
  await env.DB.prepare(`INSERT INTO passkey_challenges (mac, profile, user_id, expires_at) VALUES (?, ?, ?, ?)`)
    .bind(await macOf(env, challenge), profile, userId, now + CHALLENGE_TTL_MS)
    .run();
}

/** The question an answer signed, once: asked by this site for this app and this account, and never answered before */
async function takeChallenge(
  env: Env,
  clientData: unknown,
  profile: Profile,
  userId: string | null,
  now: number
): Promise<string> {
  let challenge: unknown;
  try {
    const signed = JSON.parse(new TextDecoder().decode(fromBase64Url(String(clientData)))) as { challenge?: unknown };
    challenge = signed.challenge;
  } catch {
    throw new HttpError(400, 'INVALID_REQUEST');
  }
  if (typeof challenge !== 'string') throw new HttpError(400, 'INVALID_REQUEST');
  const asked = await env.DB.prepare(
    `DELETE FROM passkey_challenges WHERE mac = ? AND profile = ? AND user_id IS ? AND expires_at > ? RETURNING mac`
  )
    .bind(await macOf(env, challenge), profile, userId, now)
    .first();
  if (!asked) throw new HttpError(410, 'PASSKEY_EXPIRED', 'That took too long. Try again.');
  return challenge;
}

/** True when the check passed; a wrong answer is a refusal, and what was wrong stays out of the log */
async function checked<T extends { verified: boolean }>(check: Promise<T>): Promise<(T & { verified: true }) | null> {
  const result = await check.catch(() => null);
  return result?.verified ? (result as T & { verified: true }) : null;
}

const refused = () => new HttpError(401, 'PASSKEY_REFUSED', 'This passkey did not work. Try again.');

// ---------- Signing in ----------

/** POST /api/v1/auth/passkey/options: a question any of this site's keys can sign, with no address asked for */
export async function passkeyQuestion(request: Request, env: Env, url: URL, profile: Profile): Promise<Response> {
  const site = siteOf(env, url);
  const network = await signInNetwork(request, env);
  const now = Date.now();
  if (network && limitsApply(request, env)) {
    const bucket = `passkey-network-hour:${await hmac(env.OTP_PEPPER, network)}`;
    const exceeded = await exceededLimit(env, [{ bucket, max: PASSKEYS_PER_NETWORK_HOUR, windowMs: HOUR_MS }], now);
    if (exceeded) throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', exceeded.retryAfter);
  }
  const { generateAuthenticationOptions } = await webauthn();
  const options = await generateAuthenticationOptions({
    rpID: site,
    userVerification: 'required',
    timeout: CHALLENGE_TTL_MS
  });
  await ask(env, options.challenge, profile, null, now);
  return json(options);
}

interface KeyRow {
  id: string;
  profile: Profile;
  public_key: string;
  sign_count: number;
  user_id: string;
  email: string;
  role: User['role'];
  status: User['status'];
}

/** POST /api/v1/auth/passkey: the signed answer, exchanged for a session of the account the key belongs to */
export async function passkeySignIn(
  request: Request,
  env: Env,
  url: URL,
  profile: Profile,
  ctx?: ExecutionContext
): Promise<Response> {
  const site = siteOf(env, url);
  await signInNetwork(request, env);
  const { answer } = await readJson<{ answer?: Partial<AuthenticationResponseJSON> }>(request);
  const now = Date.now();
  const challenge = await takeChallenge(env, answer?.response?.clientDataJSON, profile, null, now);
  try {
    if (typeof answer?.id !== 'string') throw refused();
    const key = await env.DB.prepare(
      `SELECT k.id, k.profile, k.public_key, k.sign_count, k.user_id, u.email, u.role, u.status
       FROM passkeys k JOIN users u ON u.id = k.user_id WHERE k.id = ?`
    )
      .bind(answer.id)
      .first<KeyRow>();
    if (!key) throw new HttpError(401, 'PASSKEY_UNKNOWN', 'This passkey was removed.');
    if (key.profile !== profile)
      throw new HttpError(403, 'PASSKEY_OTHER_APP', 'This passkey opens the learner app. Choose the one marked Admin.');
    if (answer.response?.userHandle !== toBase64Url(await handleOf(key.user_id, profile))) throw refused();
    const { verifyAuthenticationResponse } = await webauthn();
    const result = await checked(
      verifyAuthenticationResponse({
        response: answer as AuthenticationResponseJSON,
        expectedChallenge: challenge,
        expectedOrigin: url.origin,
        expectedRPID: site,
        requireUserVerification: true,
        credential: { id: key.id, publicKey: fromBase64Url(key.public_key), counter: key.sign_count }
      })
    );
    if (!result) throw refused();
    if (key.status === 'blocked') throw new HttpError(403, 'PASSKEY_BLOCKED', 'This account cannot sign in.');
    if (profile === 'admin' && key.role !== 'admin')
      throw new HttpError(403, 'FORBIDDEN', 'Administrator access is required.');
    // The count moves on only from the one just checked, and only while the key is still there
    const used = await env.DB.prepare(
      `UPDATE passkeys SET sign_count = ?, last_used_at = ? WHERE id = ? AND sign_count = ?`
    )
      .bind(result.authenticationInfo.newCounter, now, key.id, key.sign_count)
      .run();
    if (!used.meta.changes) throw refused();
    const user: User = { id: key.user_id, email: key.email, role: key.role, status: key.status };
    const response = await signedIn(env, user, now, VIA[profile], key.id);
    afterAnswer(ctx, countEvent(env, 'passkey.signedIn', now));
    return response;
  } catch (err) {
    if (err instanceof HttpError && err.status < 500) afterAnswer(ctx, countEvent(env, 'passkey.refused', now));
    throw err;
  }
}

// ---------- The keys of a signed-in account ----------

/** Whether this session proved who it is recently enough to change the account's keys */
const confirmed = (user: User, now: number) => !!user.provedAt && now - user.provedAt < CONFIRM_MS;

function needConfirmed(user: User, now: number): void {
  if (!confirmed(user, now)) throw new HttpError(403, 'CONFIRM_ACCOUNT', 'Sign in again to change your passkeys.');
}

/**
 * A new key for the admin needs more than a recent sign-in (0535): the first is made straight after Google, later ones
 * after Google or another admin key, and none in the emergency window, whose code proves less than either.
 */
async function needAdminSignIn(env: Env, user: User): Promise<void> {
  const known = user.via === 'admin-passkey' && (await keysOf(env, user, 'admin')).length > 0;
  if (user.via !== 'google' && !known)
    throw new HttpError(403, 'CONFIRM_WITH_GOOGLE', 'Continue with Google to add a passkey.');
}

async function needAllowance(env: Env, user: User, now: number): Promise<void> {
  const limit = { bucket: `passkey-account-hour:${user.id}`, max: CHANGES_PER_ACCOUNT_HOUR, windowMs: HOUR_MS };
  const exceeded = await exceededLimit(env, [limit], now);
  if (exceeded) throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', exceeded.retryAfter);
}

async function keysOf(env: Env, user: User, profile: Profile) {
  const { results } = await env.DB.prepare(
    `SELECT id, name, transports, created_at, last_used_at FROM passkeys
     WHERE user_id = ? AND profile = ? ORDER BY created_at DESC`
  )
    .bind(user.id, profile)
    .all<{ id: string; name: string | null; transports: string; created_at: number; last_used_at: number | null }>();
  return results;
}

async function listKeys(env: Env, user: User, profile: Profile): Promise<Response> {
  const passkeys = (await keysOf(env, user, profile)).map((k): Passkey => ({
    id: k.id,
    name: k.name,
    createdAt: k.created_at,
    lastUsedAt: k.last_used_at
  }));
  const list: PasskeyList = { passkeys, confirmed: confirmed(user, Date.now()) };
  return json(list);
}

/** What the browser needs to make a key for this account and app, leaving out the devices that already hold one */
async function newKeyOptions(env: Env, site: string, user: User, profile: Profile, now: number): Promise<Response> {
  const keys = await keysOf(env, user, profile);
  if (keys.length >= MOST_KEYS) throw new HttpError(409, 'PASSKEY_LIMIT', 'Remove a passkey before adding another.');
  const { generateRegistrationOptions } = await webauthn();
  const options = await generateRegistrationOptions({
    rpName: 'Fluent',
    rpID: site,
    userID: await handleOf(user.id, profile),
    // One person can hold a key of each app: the phone lists them by these names
    userName: profile === 'admin' ? `${user.email} (Admin)` : user.email,
    userDisplayName: user.email,
    timeout: CHALLENGE_TTL_MS,
    attestationType: 'none',
    supportedAlgorithmIDs: ALGORITHMS,
    excludeCredentials: keys.map((k) => ({ id: k.id, transports: k.transports.split(' ').filter(Boolean) })),
    // Discoverable, so signing in asks for no address; verified by the device, in the way the person set it up
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
  });
  await ask(env, options.challenge, profile, user.id, now);
  return json(options);
}

const TRANSPORT = /^[a-z-]{1,20}$/;

/** Keeps the key the device just made, and returns its ID */
async function saveKey(
  request: Request,
  env: Env,
  url: URL,
  site: string,
  user: User,
  profile: Profile,
  now: number
): Promise<string> {
  const { answer } = await readJson<{ answer?: Partial<RegistrationResponseJSON> }>(request);
  const challenge = await takeChallenge(env, answer?.response?.clientDataJSON, profile, user.id, now);
  const { verifyRegistrationResponse } = await webauthn();
  const result = await checked(
    verifyRegistrationResponse({
      response: answer as RegistrationResponseJSON,
      expectedChallenge: challenge,
      expectedOrigin: url.origin,
      expectedRPID: site,
      requireUserVerification: true,
      supportedAlgorithmIDs: ALGORITHMS
    })
  );
  if (!result?.registrationInfo) throw new HttpError(400, 'PASSKEY_REFUSED', 'This passkey did not work. Try again.');
  const { credential, aaguid } = result.registrationInfo;
  const transports = (credential.transports ?? []).filter((t) => TRANSPORT.test(t)).slice(0, 6);
  // A key already kept, by this account or another, stays as it is; the limit holds for two answers at once; and
  // someone who stopped being an administrator meanwhile gets no admin key
  const saved = await env.DB.prepare(
    `INSERT INTO passkeys (id, user_id, profile, public_key, sign_count, transports, name, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
     WHERE (SELECT count(*) FROM passkeys WHERE user_id = ?2 AND profile = ?3) < ?9
       AND EXISTS (SELECT 1 FROM users WHERE id = ?2 AND (?3 = 'learner' OR role = 'admin'))
     ON CONFLICT(id) DO NOTHING`
  )
    .bind(
      credential.id,
      user.id,
      profile,
      toBase64Url(credential.publicKey),
      credential.counter,
      transports.join(' '),
      MAKERS[aaguid] ?? null,
      now,
      MOST_KEYS
    )
    .run();
  if (!saved.meta.changes) throw new HttpError(409, 'PASSKEY_EXISTS', 'This passkey is already saved.');
  return credential.id;
}

/** Removes one of the account's keys. A key already gone answers the same, so a retry after a lost answer is safe. */
async function removeKey(env: Env, user: User, profile: Profile, id: string, now: number): Promise<void> {
  const key = { key: id, profile, mac: user.session ?? '' };
  const removed = await sendToStore(env, user.id, 'remove-key', undefined, now, key);
  if (!removed.ok) throw new HttpError(503, 'SESSION_UNAVAILABLE');
}

const KEY_PATH = /^\/(options|[A-Za-z0-9_-]{8,1400})$/;

/**
 * The passkeys of the signed-in account for one app: GET lists them, POST /options and POST make one, DELETE /<id>
 * removes one. `rest` is the path after the resource.
 */
export async function handlePasskeys(
  request: Request,
  env: Env,
  url: URL,
  user: User,
  profile: Profile,
  rest: string,
  ctx?: Parameters<typeof afterAnswer>[0]
): Promise<Response> {
  const site = siteOf(env, url);
  const part = KEY_PATH.exec(rest)?.[1];
  const method = request.method;
  if (!rest && method === 'GET') return listKeys(env, user, profile);
  const making = method === 'POST' && (!rest || part === 'options');
  const removing = method === 'DELETE' && !!part && part !== 'options';
  if (!making && !removing) throw new HttpError(404, 'NOT_FOUND');
  const now = Date.now();
  needConfirmed(user, now);
  if (making && profile === 'admin') await needAdminSignIn(env, user);
  await needAllowance(env, user, now);
  if (making && part) return newKeyOptions(env, site, user, profile, now);
  const id = making ? await saveKey(request, env, url, site, user, profile, now) : part!;
  if (removing) await removeKey(env, user, profile, id, now);
  if (profile === 'admin') await recordEvent(env, user.email, making ? 'passkey.create' : 'passkey.remove', { id });
  afterAnswer(ctx, countEvent(env, making ? 'passkey.created' : 'passkey.removed', now));
  return listKeys(env, user, profile);
}
