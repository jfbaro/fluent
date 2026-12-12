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

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
