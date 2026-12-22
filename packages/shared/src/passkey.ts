/**
 * Passkeys in the browser (decision 0534), for both apps: whether this device can keep one, the two questions the
 * Worker asks it, and the note that this app has used one, which puts it first the next time. The options and the
 * answers travel as JSON with base64url text, as the Worker writes and reads them.
 *
 * The learner's screens load this file on their own, so it imports nothing that changes with the app: an update that
 * leaves passkeys alone does not fetch it again (R215).
 */
import type { MeResponse } from './api.ts';
import { fromBase64Url, toBase64Url } from './bytes.ts';

/** Each app has its own keys (0535): one made in the learner app never opens Admin, nor the other way round */
type PasskeyApp = 'learner' | 'admin';

const note = (app: PasskeyApp) => (app === 'admin' ? 'fluent.passkey.admin' : 'fluent.passkey');

/** Whether this app has signed in with a passkey here, or made one */
export function passkeyUsedHere(app: PasskeyApp): boolean {
  try {
    return localStorage.getItem(note(app)) !== null;
  } catch {
    return false;
  }
}

/** Keeps or drops the note. It names no key and no account. */
export function notePasskey(app: PasskeyApp, used: boolean): void {
  try {
    if (used) localStorage.setItem(note(app), 'true');
    else localStorage.removeItem(note(app));
  } catch {
    // Without the note the passkey stays a quiet line on Sign in.
  }
}

/** What the person did instead of using a key: closed the dialog, let it time out, or had none to choose */
export function passkeyDismissed(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError');
}

/** The device already holds a key for this account */
export function passkeyRepeated(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'InvalidStateError';
}

/** Whether this device can keep a passkey and check who is using it: false in an older browser or without a lock */
export async function passkeysWork(): Promise<boolean> {
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

const text = (bytes: ArrayBuffer | null) => (bytes ? toBase64Url(bytes) : undefined);

/** Asks the device to make a passkey, and returns what the Worker keeps of it */
export async function createPasskey(options: PublicKeyCredentialCreationOptionsJSON): Promise<unknown> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      ...options,
      challenge: fromBase64Url(options.challenge),
      user: { ...options.user, id: fromBase64Url(options.user.id) },
      excludeCredentials: options.excludeCredentials?.map((key) => ({ ...key, id: fromBase64Url(key.id) }))
    } as PublicKeyCredentialCreationOptions
  })) as PublicKeyCredential;
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    ...envelope(credential),
    response: {
      clientDataJSON: text(response.clientDataJSON),
      attestationObject: text(response.attestationObject),
      transports: response.getTransports?.()
    }
  };
}

/** Asks for one of this site's passkeys, and returns the signed answer */
async function signWithPasskey(options: PublicKeyCredentialRequestOptionsJSON): Promise<{ id: string }> {
  const credential = (await navigator.credentials.get({
    publicKey: {
      ...options,
      challenge: fromBase64Url(options.challenge),
      allowCredentials: undefined
    } as PublicKeyCredentialRequestOptions
  })) as PublicKeyCredential;
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    ...envelope(credential),
    response: {
      clientDataJSON: text(response.clientDataJSON),
      authenticatorData: text(response.authenticatorData),
      signature: text(response.signature),
      userHandle: text(response.userHandle)
    }
  } as { id: string };
}

const envelope = ({ id, type }: PublicKeyCredential) => ({ id, rawId: id, type, clientExtensionResults: {} });

/** The app's own request to the Worker, which throws an error with the Worker's `code` */
type Api = <T>(path: string, init: { method?: string; body?: unknown }) => Promise<T>;

/** Asks for a passkey and exchanges its signed answer for a session. Throws a DOMException when none was used. */
export async function signInWithPasskey(app: PasskeyApp, api: Api): Promise<MeResponse> {
  const path = `/api/v1/auth/${app === 'admin' ? 'admin-' : ''}passkey`;
  const answer = await signWithPasskey(await api(`${path}/options`, { method: 'POST' }));
  try {
    const me = await api<MeResponse>(path, { body: { answer } });
    notePasskey(app, true);
    return me;
  } catch (err) {
    if ((err as { code?: unknown }).code === 'PASSKEY_UNKNOWN') {
      notePasskey(app, false);
      forgetPasskey(answer.id);
    }
    throw err;
  }
}

/** Tells the password manager that this site no longer knows a key, so it stops offering it; not every browser can */
function forgetPasskey(id: string): void {
  const signal = (PublicKeyCredential as { signalUnknownCredential?: (key: object) => Promise<void> })
    .signalUnknownCredential;
  void signal?.call(PublicKeyCredential, { rpId: location.hostname, credentialId: id }).catch(() => undefined);
}
