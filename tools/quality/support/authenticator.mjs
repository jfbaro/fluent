// A passkey made of plain code, for tests: it signs what a phone would sign, with a real ES256 key, and every part of
// an answer can be made wrong. The browser tests use Chrome's own virtual authenticator instead.
import { fromBase64Url, toBase64Url } from '@fluent/shared/bytes';

const utf8 = (text) => new TextEncoder().encode(text);
const sha256 = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const join = (...parts) => new Uint8Array(parts.flatMap((part) => [...part]));

/** The few shapes of CBOR a key needs, written by hand so nothing here comes from the library under test */
function cbor(value) {
  const start = (kind, n) =>
    n < 24 ? [(kind << 5) | n] : n < 256 ? [(kind << 5) | 24, n] : [(kind << 5) | 25, n >> 8, n & 255];
  if (typeof value === 'number') return value < 0 ? start(1, -1 - value) : start(0, value);
  if (typeof value === 'string') return [...start(3, value.length), ...utf8(value)];
  if (value instanceof Uint8Array) return [...start(2, value.length), ...value];
  return [...start(5, value.size), ...[...value].flatMap(([key, part]) => [...cbor(key), ...cbor(part)])];
}

const PRESENT = 0x01;
const VERIFIED = 0x04;
const NEW_KEY = 0x40;

/** A signature as a phone sends it: ASN.1 DER, where Web Crypto gives two plain numbers of 32 bytes */
function der(signature) {
  const integer = (bytes) => {
    const start = bytes.findIndex((b) => b !== 0);
    const value = [...bytes.slice(start < 0 ? 31 : start)];
    if (value[0] & 0x80) value.unshift(0);
    return [0x02, value.length, ...value];
  };
  const body = [...integer(signature.slice(0, 32)), ...integer(signature.slice(32))];
  return new Uint8Array([0x30, body.length, ...body]);
}

/** The first bytes of what is signed: whose name, whether the person was verified, and the use count */
async function head(site, flags, count) {
  const counter = new Uint8Array(4);
  new DataView(counter.buffer).setUint32(0, count);
  return join(await sha256(utf8(site)), [flags], counter);
}

const clientData = (type, challenge, origin) => utf8(JSON.stringify({ type, challenge, origin, crossOrigin: false }));

/**
 * A key for one account of one site. `create` answers a question to make it, and `sign` one to sign in with it.
 * `over` changes any part: origin, site, verified, count, handle.
 * @param {{ origin: string, aaguid?: string, counts?: boolean }} phone
 */
export async function passkey({ origin, aaguid = 'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4', counts = false }) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const point = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const rawId = crypto.getRandomValues(new Uint8Array(32));
  const id = toBase64Url(rawId);
  let uses = 0;
  let owner = null;
  return {
    id,
    async create(options, over = {}) {
      owner = options.user.id;
      const flags = PRESENT | NEW_KEY | (over.verified === false ? 0 : VERIFIED);
      const publicKey = cbor(
        new Map([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, fromBase64Url(point.x)],
          [-3, fromBase64Url(point.y)]
        ])
      );
      const authData = join(
        await head(over.site ?? options.rp.id, flags, 0),
        aaguid
          .replaceAll('-', '')
          .match(/../g)
          .map((pair) => parseInt(pair, 16)),
        [0, rawId.length],
        rawId,
        publicKey
      );
      const attestation = cbor(
        new Map([
          ['fmt', 'none'],
          ['attStmt', new Map()],
          ['authData', authData]
        ])
      );
      return {
        id,
        rawId: id,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
          clientDataJSON: toBase64Url(
            clientData(over.type ?? 'webauthn.create', over.challenge ?? options.challenge, over.origin ?? origin)
          ),
          attestationObject: toBase64Url(attestation),
          transports: ['internal', 'hybrid']
        }
      };
    },
    async sign(options, over = {}) {
      uses = over.count ?? (counts ? uses + 1 : 0);
      const flags = PRESENT | (over.verified === false ? 0 : VERIFIED);
      const authData = await head(over.site ?? options.rpId, flags, uses);
      const data = clientData(over.type ?? 'webauthn.get', over.challenge ?? options.challenge, over.origin ?? origin);
      const signature = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        over.privateKey ?? pair.privateKey,
        join(authData, await sha256(data))
      );
      return {
        id: over.id ?? id,
        rawId: over.id ?? id,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
          clientDataJSON: toBase64Url(data),
          authenticatorData: toBase64Url(authData),
          signature: toBase64Url(der(new Uint8Array(signature))),
          userHandle: over.handle ?? owner
        }
      };
    }
  };
}
