/** JSON contracts between the PWAs and the Worker under /api/v1. */

export type Role = 'learner' | 'admin';
export type UserStatus = 'invited' | 'active' | 'revoked';

export interface MeResponse {
  user: { id: string; email: string; role: Role };
}

export interface ApiError {
  error: string;
  message: string;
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
  createdAt: number;
  lastSeenAt: number | null;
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
  timings: Record<'launchMs' | 'audioStartMs' | 'saveMs' | 'worstFrameMs', UsageTiming>;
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
  recent: { type: string; name: string; message: string | null; amount: string; currency: string; tier: string | null; paidAt: number }[];
}

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
