/**
 * A phone that keeps passkeys, for the browser tests (decision 0534). Chrome brings its own virtual authenticator, so
 * there the browser's real passkey code runs. Safari's test browser has none: it gets a stand-in for the two calls a
 * page makes, answered by a key made of plain code (tools/quality/support/authenticator.mjs), which proves Fluent's
 * screens and the Worker, not Safari's own dialog. A real iPhone and a real Android stay in docs/quality/iphone-script.md.
 */
import type { CDPSession, Page } from '@playwright/test';
import { passkey } from '../../tools/quality/support/authenticator.mjs';
import { BASE } from './fluent.ts';

/** The local Worker by name: a passkey belongs to a name, and 127.0.0.1 is only a number */
export const NAMED = BASE.replace('127.0.0.1', 'localhost');

/** The learner app's and Admin's button on Sign in: on an iPhone, as in Safari's tests, the learner app names Face ID (0537) */
export const withPasskey = (page: Page) =>
  page.getByRole('button', { name: /^Sign in with (a passkey|Face ID|Touch ID)$/ });

export interface PasskeyPhone {
  /** How many keys the phone keeps */
  keys(): Promise<number>;
  /** From now on the person closes the dialog, or uses the key again */
  dismisses(on: boolean): Promise<void>;
  /** The person deletes every key in the phone's own settings: with two, the phone chooses which one it offers */
  forgets(): Promise<void>;
}

async function chromePhone(page: Page): Promise<PasskeyPhone> {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable', { enableUI: false });
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true
    }
  });
  return {
    keys: async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials.length,
    dismisses: async (on) => {
      await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: !on });
    },
    forgets: async () => {
      await cdp.send('WebAuthn.clearCredentials', { authenticatorId });
    }
  };
}

/** What the page's stand-in asks for: an answer, or the name of the browser's error */
type Reply = { answer: Awaited<ReturnType<Awaited<ReturnType<typeof passkey>>['sign']>> } | { error: string };

async function standInPhone(page: Page): Promise<PasskeyPhone> {
  const kept: { key: Awaited<ReturnType<typeof passkey>>; user: string }[] = [];
  let dismissed = false;
  const reply = async (making: boolean, options: any): Promise<Reply> => {
    if (dismissed) return { error: 'NotAllowedError' };
    if (!making) {
      const latest = kept.at(-1);
      return latest ? { answer: await latest.key.sign(options) } : { error: 'NotAllowedError' };
    }
    if (kept.some(({ key }) => options.excludeCredentials?.some((known: { id: string }) => known.id === key.id)))
      return { error: 'InvalidStateError' };
    const key = await passkey({ origin: new URL(page.url()).origin });
    const answer = await key.create(options);
    kept.push({ key, user: options.user.id });
    return { answer: answer as never };
  };
  await page.exposeFunction('fluentPasskey', reply);
  await page.addInitScript(() => {
    const ask = (window as unknown as { fluentPasskey: (making: boolean, options: unknown) => Promise<any> })
      .fluentPasskey;
    const text = (bytes: ArrayBuffer) =>
      btoa(String.fromCharCode(...new Uint8Array(bytes)))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '');
    const bytes = (value?: string) =>
      value && Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)).buffer;
    /** The options as JSON, with every binary part as text */
    const plain = (value: any): any =>
      value instanceof ArrayBuffer || ArrayBuffer.isView(value)
        ? text(value instanceof ArrayBuffer ? value : (value.buffer as ArrayBuffer))
        : Array.isArray(value)
          ? value.map(plain)
          : value && typeof value === 'object'
            ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]))
            : value;
    const call = (making: boolean) => async (request: { publicKey: unknown }) => {
      const reply = await ask(making, plain(request.publicKey));
      if (reply.error) throw new DOMException('The person closed the dialog', reply.error);
      const { transports, ...response } = reply.answer.response;
      return {
        id: reply.answer.id,
        type: 'public-key',
        response: {
          ...Object.fromEntries(Object.entries(response).map(([k, v]) => [k, bytes(v as string)])),
          getTransports: () => transports
        }
      };
    };
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: { isUserVerifyingPlatformAuthenticatorAvailable: async () => true }
    });
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { create: call(true), get: call(false) }
    });
  });
  return {
    keys: async () => kept.length,
    dismisses: async (on) => void (dismissed = on),
    forgets: async () => void (kept.length = 0)
  };
}

/** Makes `page` a phone that can keep passkeys. Call it before the page opens Fluent. */
export function passkeyPhone(page: Page, browserName: string): Promise<PasskeyPhone> {
  return browserName === 'chromium' ? chromePhone(page) : standInPhone(page);
}
