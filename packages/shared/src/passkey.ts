/**
 * Passkeys in the browser (decision 0534), for both apps: whether this device can keep one, and the two questions the
 * Worker asks it. The options and the answers travel as JSON with base64url text, as the Worker writes and reads them.
 */
import { fromBase64Url, toBase64Url } from './bytes.ts';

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
export async function signWithPasskey(options: PublicKeyCredentialRequestOptionsJSON): Promise<{ id: string }> {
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

/** Tells the password manager that this site no longer knows a key, so it stops offering it; not every browser can */
export function forgetPasskey(id: string): void {
  const signal = (PublicKeyCredential as { signalUnknownCredential?: (key: object) => Promise<void> })
    .signalUnknownCredential;
  void signal?.call(PublicKeyCredential, { rpId: location.hostname, credentialId: id }).catch(() => undefined);
}
