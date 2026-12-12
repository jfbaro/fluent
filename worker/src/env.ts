export interface SendEmailBinding {
  send(message: { from: string; to: string; subject: string; text: string; html?: string }): Promise<unknown>;
}

export interface Env {
  DB: D1Database;
  OBJECTS: R2Bucket;
  ASSETS: Fetcher;
  EMAIL?: SendEmailBinding;
  /** 'email' sends through Cloudflare Email Service; 'admin-relay' shows codes to admins; 'dev-log' logs them (local only) */
  OTP_DELIVERY: 'email' | 'admin-relay' | 'dev-log';
  SENDER_EMAIL: string;
  OTP_PEPPER: string;
  SESSION_PEPPER: string;
  PUBLISH_TOKEN: string;
  /** Verification token from the Ko-fi webhooks page; the webhook route is off while it is unset */
  KOFI_VERIFICATION_TOKEN?: string;
}

export interface User {
  id: string;
  email: string;
  role: 'learner' | 'admin';
  status: 'invited' | 'active' | 'revoked';
}
