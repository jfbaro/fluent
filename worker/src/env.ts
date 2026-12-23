/**
 * The Worker's bindings, secrets and settings, and the signed-in user every handler receives.
 */
export interface Env {
  DB: D1Database;
  /** Anonymous Admin counts. Only the Worker holds the read-only SQL API token (0237). */
  ADMIN_ANALYTICS?: AnalyticsEngineDataset;
  ADMIN_DATASET?: string;
  ANALYTICS_ACCOUNT_ID?: string;
  ANALYTICS_TOKEN?: string;
  LEARNERS: DurableObjectNamespace;
  /** One object that adds up the usage changes of every learner store (0570) */
  USAGE_TALLY: DurableObjectNamespace;
  OBJECTS: R2Bucket;
  ASSETS: Fetcher;
  /** 'email' sends codes through Resend (decision 0107); 'admin-relay' shows them to admins; 'dev-log' logs them (local only) */
  OTP_DELIVERY: 'email' | 'admin-relay' | 'dev-log';
  /** The address emails come from, on a domain verified in Resend, such as codigo@example.com; empty without email */
  SENDER_EMAIL: string;
  /** Resend API key with sending access only, for that domain only; email delivery needs it */
  RESEND_API_KEY?: string;
  MAIL_SLOTS?: number;
  OTP_PEPPER: string;
  SESSION_PEPPER: string;
  PUBLISH_TOKEN: string;
  /** Verification token from the Ko-fi webhooks page; the webhook route is off while it is unset */
  KOFI_VERIFICATION_TOKEN?: string;
  /** Cloudflare Turnstile widget keys; the human check on sign-in is on when both are set (decision 0014) */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  /** Google OAuth client for Sign in with Google (decision 0022); the button shows when both are set */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  RESEND_MONTHLY_LIMIT?: number;
  /** Only this administrator can register devices for owner alerts. */
  OWNER_EMAIL?: string;
  /**
   * The address this site is known by, `https://fluent.example` (decision 0123). Set by setup:cloudflare --domain.
   * Link previews and the links the learner app shares name it, so every copy of the app, whichever address it was
   * installed from, sends people to the one address. Unset, they name the address the page was asked on.
   */
  PUBLIC_ORIGIN?: string;
  /** Web Push keys for study reminders (decision 0024): base64url P-256 public point and private scalar */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  /** Contact for push services, mailto: or https:; defaults to mailto:OWNER_EMAIL */
  VAPID_SUBJECT?: string;
  /**
   * Staging only (decision 0081): a fine-grained GitHub token for this repository, allowed to start and read Actions.
   * With it, staging's admin offers Publish to production; production never holds it (tools/release/parity.mjs).
   */
  GITHUB_PROMOTE_TOKEN?: string;
  /** In-memory limiter at each Cloudflare location, in front of every D1 limit on /api/v1/auth */
  AUTH_LIMITER?: RateLimit;
  /** In-memory limiter for every other API call and the learner page */
  REQUEST_LIMITER?: RateLimit;
}

export interface User {
  id: string;
  email: string;
  role: 'learner' | 'admin';
  status: 'invited' | 'active' | 'blocked';
  /** How this session was signed in (decisions 0022, 0534 and 0535): 'passkey' is the learner app's own key */
  via?: 'code' | 'google' | 'passkey' | 'admin-passkey';
  /** When it was: changing the account's passkeys needs a recent sign-in. Unknown for a session from before 0534 */
  provedAt?: number;
  /** The session's fingerprint, never sent to a phone */
  session?: string;
}

/** Signed in one of the two ways the admin always takes: with Google, or with a passkey made for it (0535) */
export const forAdmin = (user: User) => user.via === 'google' || user.via === 'admin-passkey';
