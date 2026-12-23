/**
 * The passkey library, on its own so that only a passkey request starts it (decision 0536): every other request to a
 * new copy of the Worker would wait for it otherwise. `passkeys.ts` loads this with a dynamic import, and only the four
 * functions named here are kept in the bundle.
 */
export {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} from '@simplewebauthn/server';
