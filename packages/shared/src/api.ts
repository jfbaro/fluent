/** JSON contracts between the PWAs and the Worker under /api/v1. */

import type { HistogramName } from './usage.ts';

export type Role = 'learner' | 'admin';

/** Languages of the interface and of the emails Fluent sends */
export type InterfaceLanguage = 'en' | 'pt-BR' | 'es' | 'fr';
export const INTERFACE_LANGUAGES: readonly InterfaceLanguage[] = ['en', 'pt-BR', 'es', 'fr'];
export type UserStatus = 'invited' | 'active' | 'blocked';

/**
 * Who can get an account by signing in (decisions 0014 and 0045): open, paused by the admin's sign-up switch, or
 * invitation only, which applies to email codes while an admin relays them.
 */
export type SignUpMode = 'open' | 'paused' | 'invite';
/** The admin's sign-up switch, the red button under Overview (decision 0045) */
export type SignUpChoice = Exclude<SignUpMode, 'invite'>;

export interface MeResponse {
  user: { id: string; email: string; role: Role };
  /** GET /api/v1/me only: whether this session may use the admin (administrators signed in with Google, decision 0022) */
  adminAccess?: boolean;
}

export interface ApiError {
  error: string;
  message: string;
  /** Seconds until a refused request may be repeated (429 responses) */
  retryAfter?: number;
}

/** GET /api/v1/auth/options: what the sign-in screen needs before it asks for a code */
export interface SignInOptions {
  signUp: SignUpMode;
  /** Cloudflare Turnstile site key when the human check is on */
  humanCheck: { siteKey: string } | null;
  /** Sign in with Google (decision 0022), with the sign-up mode that applies to it; null when not configured */
  google: { signUp: SignUpChoice } | null;
  /** The owner opened the break-glass window: the admin accepts email codes for now (decision 0022) */
  adminCodes: boolean;
}

/** POST /api/v1/auth/google/start: the app goes to this address to sign in with Google */
export interface GoogleStart {
  url: string;
}

/** POST /api/v1/auth/google/start and /collect: the secret only the app that started the attempt knows */
export interface GoogleHandoff {
  handoff: string;
  returnTo?: 'learner' | 'admin';
}

/** POST /api/v1/auth/request */
export interface CodeRequest {
  email: string;
  /** Turnstile token from the sign-in screen */
  humanCheck?: string;
  /** The sign-in screen's language; the email is written in it */
  language?: InterfaceLanguage;
}

export interface SubmissionRequest {
  clientId: string;
  term: string;
  meaning: string;
  explanationLanguage: string;
}

export type SubmissionStatus = 'with_editor' | 'accepted' | 'rejected' | 'withdrawn';

export interface SubmissionView {
  id: string;
  clientId: string;
  term: string;
  meaning: string;
  explanationLanguage: string;
  status: SubmissionStatus;
  createdAt: number;
  resolvedAt: number | null;
  resolutionNote: string | null;
  email?: string;
}

export interface UserView {
  id: string;
  email: string;
  role: Role;
  status: UserStatus;
  /** Country the account signed up from, when it was not invited */
  country: string | null;
  createdAt: number;
  lastSeenAt: number | null;
}

/** Sign-in events counted per UTC day (worker/src/auth.ts) */
export const SECURITY_EVENTS = [
  'code.sentExisting',
  'code.sentNew',
  'account.created',
  'code.refusedByCheck',
  'code.browserLimit',
  'code.limited',
  'code.newAddressCapReached',
  'code.signUpPaused',
  'code.invitationOnly',
  'code.blockedAccount',
  'verify.wrongCode',
  'email.failed',
  'google.signedIn',
  'google.cancelled',
  'google.unverified',
  'google.signUpClosed',
  'google.blocked',
  'google.failed'
] as const;
export type SecurityEvent = (typeof SECURITY_EVENTS)[number];

/** GET /api/v1/admin/security */
export interface SecurityReport {
  /** Sign-up as the admin set it, and the mode in force for email codes (admin-relay delivery is always invitation only) */
  signUp: SignUpChoice;
  signUpInForce: SignUpMode;
  /** When the switch last changed and who changed it; null until someone changes it */
  signUpChangedAt: number | null;
  signUpChangedBy: string | null;
  dailyCap: number;
  /** Codes sent to new addresses so far today (UTC) */
  newAddressCodesToday: number;
  humanCheck: boolean;
  /** Sign in with Google is configured (decision 0022) */
  google: boolean;
  delivery: 'email' | 'admin-relay' | 'dev-log';
  /** Last 14 UTC days, newest first */
  days: { day: string; events: Partial<Record<SecurityEvent, number>> }[];
}

export interface PublicationView {
  generation: number;
  releaseId: string;
  htmlSha256: string;
  manifestKey: string;
  publishedAt: number;
  publishedBy: string;
  note: string | null;
  current: boolean;
}

/** GET /api/v1/admin/usage: usage statistics over the last `days` days (docs/decisions/0011) */
export interface UsageTiming {
  /** Bucket counts, bounds in HISTOGRAMS (usage.ts); null without data */
  counts: number[] | null;
  /** Upper bound of the bucket holding the median and the 90th percentile, in ms; Infinity means above the last bound */
  p50: number | null;
  p90: number | null;
}

export interface UsageSummary {
  counters: Record<string, number>;
  timings: Record<HistogramName, UsageTiming>;
}

export interface UsageReport {
  days: number;
  /** First day included, YYYY-MM-DD */
  from: string;
  installs: number;
  totals: UsageSummary;
  platforms: Partial<Record<'ios' | 'android' | 'other', UsageSummary>>;
  daily: { day: string; learners: number; sessions: number; activeMs: number; reviews: number }[];
  learners: {
    email: string;
    installs: number;
    activeDays: number;
    sessions: number;
    activeMs: number;
    reviews: number;
    platform: string | null;
    release: string | null;
    lastUploadAt: number;
  }[];
  /** Latest value per install */
  releases: { value: string; installs: number }[];
  gestures: { value: string; installs: number }[];
  explanations: { value: string; installs: number }[];
  standalone: { value: string; installs: number }[];
  errors: { message: string; source: string; count: number; learners: number }[];
}

/** GET /api/v1/admin/support: Ko-fi payments (docs/decisions/0013) */
export interface SupportReport {
  /** Whether the Ko-fi verification token is set on the Worker */
  configured: boolean;
  allTime: { currency: string; amount: number; count: number }[];
  last30Days: { currency: string; amount: number; count: number }[];
  /** Latest 20; `message` only when the supporter made it public */
  recent: {
    type: string;
    name: string;
    message: string | null;
    amount: string;
    currency: string;
    tier: string | null;
    paidAt: number;
  }[];
}

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
