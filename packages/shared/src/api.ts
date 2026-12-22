/** JSON contracts between the PWAs and the Worker under /api/v1. */

import type { FaultKind, HistogramName, UsageContext, UsageDay, UsageFault } from './usage.ts';

export type Role = 'learner' | 'admin';

/** Languages of the interface and of the emails Fluent sends */
export type InterfaceLanguage = 'en' | 'pt-BR' | 'es' | 'fr';
/** How long an app waits for the Worker before it treats a request as unanswered */
export const REQUEST_TIMEOUT_MS = 15_000;

export const INTERFACE_LANGUAGES: readonly InterfaceLanguage[] = ['en', 'pt-BR', 'es', 'fr'];
export type UserStatus = 'invited' | 'active' | 'blocked';

/**
 * Who can get an account by signing in (decisions 0014 and 0045): open, paused by the admin's sign-up switch, or
 * invitation only, which applies to email codes while an admin relays them.
 */
export type SignUpMode = 'open' | 'invitations' | 'paused' | 'invite';
/** The admin's sign-up switch, the red button under Overview (decision 0045) */
export type SignUpChoice = Exclude<SignUpMode, 'invite'>;

export interface InvitationSummary {
  mode: SignUpChoice;
  available: number;
  earned: number | null;
}
export interface MeResponse {
  invitations?: InvitationSummary;
  user: { id: string; email: string; role: Role };
  /** GET /api/v1/me only: whether this session may use the admin (administrators signed in with Google, decision 0022) */
  adminAccess?: boolean;
  /**
   * Sign-in answers only: whether the account has progress saved on the server. A phone with no history waits for it
   * before the first card only when there is some (decisions 0114 and 0188).
   */
  savedProgress?: boolean;
  /**
   * Sign-in answers only, on staging: the id of the latest request to start as new (decision 0402). A phone that has
   * not applied it empties its copy of the account before anything reads it.
   */
  erasedProgress?: string;
}

export interface ApiError {
  error: string;
  message: string;
  /** Seconds until a refused request may be repeated (429 responses) */
  retryAfter?: number;
}

/** GET /api/v1/auth/options: what the sign-in screen needs before it asks for a code */
export interface SignInOptions {
  highLoad?: boolean;
  signUp: SignUpMode;
  /** Cloudflare Turnstile site key when the human check is on */
  humanCheck: { siteKey: string } | null;
  /** Sign in with Google (decision 0022), with the sign-up mode that applies to it; null when not configured */
  google: { signUp: SignUpChoice } | null;
  /** The owner opened the break-glass window: the admin accepts email codes for now (decision 0022) */
  adminCodes: boolean;
  /** This address can ask for a passkey (decision 0534); absent from a Worker that knows none */
  passkeys?: boolean;
}

/** One passkey, as the account that made it sees it (decision 0534). `name`: what keeps it, when it says so */
export interface Passkey {
  id: string;
  name: string | null;
  createdAt: number;
  lastUsedAt: number | null;
}

/** GET /api/v1/passkeys, and the answer to every change of them */
export interface PasskeyList {
  passkeys: Passkey[];
  /** The session signed in recently enough to make or remove one */
  confirmed: boolean;
}

/** POST /api/v1/auth/google/start: the app goes to this address to sign in with Google */
export interface GoogleStart {
  url: string;
}

/** POST /api/v1/auth/google/start and /collect: the secret only the app that started the attempt knows */
export interface GoogleHandoff {
  invitation?: string;
  handoff: string;
  returnTo?: 'learner' | 'admin';
}

/** POST /api/v1/auth/request */
export interface CodeRequest {
  invitation?: string;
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
}

/**
 * A page of an admin list (decision 0401): pass `next` back as `before` for the following page; null ends the list.
 * `total` is the whole list's size when the counts kept for Overview know it, else null.
 */
export interface UsersPage {
  /** This site lets an administrator make accounts start as new: staging and a local Worker (decision 0402) */
  startsAsNew?: true;
  users: UserView[];
  next: string | null;
  total: number | null;
}
export interface SubmissionsPage {
  submissions: SubmissionView[];
  next: string | null;
  total: number | null;
}
export interface LearnersPage {
  learners: UsageReport['learners'];
  next: string | null;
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

/** Sign-in events counted per UTC day (worker/src/sign-in/auth.ts) */
export const SECURITY_EVENTS = [
  'invitation.created',
  'invitation.used',
  'invitation.notValid',
  'invitation.extraGiven',
  'invitation.seatTaken',
  'invitation.seatsFull',
  'code.withoutInvitation',
  'google.withoutInvitation',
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
  'email.expired',
  'verify.signedIn',
  'google.limited',
  'code.checkUnavailable',
  'email.quotaReached',
  'google.signedIn',
  'google.cancelled',
  'google.unverified',
  'google.signUpClosed',
  'google.blocked',
  'google.failed',
  'passkey.created',
  'passkey.removed',
  'passkey.signedIn',
  'passkey.refused'
] as const;
export type SecurityEvent = (typeof SECURITY_EVENTS)[number];

/** GET /api/v1/admin/security */
export type LoadMode = 'automatic' | 'on' | 'off';
export interface SecurityReport {
  highLoad?: { mode: LoadMode; active: boolean; waitSeconds: number };
  /** Sign-up as the admin set it, and the mode in force for email codes (admin-relay delivery is always invitation only) */
  invitationRules?: import('./invitations.ts').InvitationRules;
  waitingInvitations?: number;
  signUp: SignUpChoice;
  signUpInForce: SignUpMode;
  /** When the switch last changed and who changed it; null until someone changes it */
  signUpChangedAt: number | null;
  signUpChangedBy: string | null;
  dailyCap: number;
  signUpPace?: number;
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

/** One condition for Publish to production (decision 0081), as staging's admin shows it */
export interface PromotionCheck {
  /** What must hold, in words */
  label: string;
  ok: boolean;
  /** Why it does not hold, and what to do; null when it holds */
  detail: string | null;
}

/**
 * The latest publish to production on GitHub, or the request for one GitHub has not started yet. `approval` is a run
 * that waits for the owner to approve it on GitHub (decision 0261).
 */
export interface PromotionRun {
  state: 'waiting' | 'approval' | 'running' | 'published' | 'failed';
  /** The commit it publishes, when GitHub says */
  commit: string | null;
  startedAt: number;
  /** Its page on GitHub, with every step's log */
  url: string;
}

/** Whether a publish to production waits for GitHub or for approval, or runs: the button waits, the panel keeps asking */
export const isUnderWay = (run: PromotionRun | null): boolean =>
  run?.state === 'waiting' || run?.state === 'approval' || run?.state === 'running';

/** GET /api/v1/admin/promotion: whether production can take the release staging serves. Staging only. */
export type PromotionView =
  | { available: false }
  | {
      available: true;
      repository: string;
      /** The release staging serves now */
      staging: { generation: number; releaseId: string; publishedAt: number } | null;
      /** Staging's last outside check that passed, with the commit it was deployed from */
      pass: { commit: string; releaseId: string; at: number } | null;
      /** The release production last got, as the deploy that put it there reported */
      production: { commit: string; releaseId: string; generation: number; at: number } | null;
      checks: PromotionCheck[];
      /** Every check holds and no publish is under way: the button may start one */
      ready: boolean;
      run: PromotionRun | null;
    };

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

/** How far one phone's daily plan got on a day (decision 0066) */
export type PlanReach = 'finished' | 'most' | 'half' | 'some' | 'none';

/** Learners who signed up in one UTC week, and how many came back (decision 0066) */
export interface UsageCohort {
  /** Monday of the UTC week, YYYY-MM-DD */
  week: string;
  signedUp: number;
  /** Of them, learners whose phones reported at least one session */
  reporting: number;
  /**
   * For 1, 7 and 30 days: of the reporting learners who signed up at least that long ago (`of`), those who studied
   * again that many days or more after the day they signed up (`learners`)
   */
  returned: { afterDays: number; learners: number; of: number }[];
}

/** A learner neither seen by the server nor reported studying for a week or more (decision 0066) */
export interface StoppedLearner {
  email: string;
  signedUpAt: number;
  /** Last UTC day with a session reported or a request to the server */
  lastActive: string;
  /** Days with a session reported, all time */
  studyDays: number;
}

/** One stored daily summary in the admin's usage export */
export interface UsageExportRow {
  email: string;
  installId: string;
  day: string;
  receivedAt: number;
  data: UsageDay;
}

/** One page of GET /api/v1/admin/usage/export (decision 0400): pass `next` as `after` until it is null */
export interface UsageExportPage {
  from: string;
  days: number;
  rows: UsageExportRow[];
  next: string | null;
}

export interface UsageReport {
  /** All recent accounts, including those outside the visible page. */
  activeLearners: number;
  sharing: number;
  invitationDays?: { day: string; created: number; used: number; expired: number; earned: number }[];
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
  /** Pass as `before` to GET /api/v1/admin/usage/learners for the next 100; null when the list is whole (0401) */
  learnersNext: string | null;
  /** Latest value per install */
  releases: { value: string; installs: number }[];
  gestures: { value: string; installs: number }[];
  explanations: { value: string; installs: number }[];
  standalone: { value: string; installs: number }[];
  /** Days of the period with a plan, per phone, by how far the plan got */
  plans: Record<PlanReach, number>;
  /** Sign-up weeks, newest first, all time rather than the period */
  cohorts: UsageCohort[];
  /** Learners who stopped, the most recent first, all time rather than the period */
  stopped: StoppedLearner[];
}

/**
 * What the Health page sums for each release and each browser (decision 0116). Each comes from its faults and, for
 * phones on a release from before 0116 that send no faults, from the counter that already counted it.
 */
export const HEALTH_PROBLEMS = ['crashes', 'launches', 'errors', 'saves', 'audio', 'offline', 'space'] as const;
export type HealthProblem = (typeof HEALTH_PROBLEMS)[number];

export interface HealthRow {
  /** A release as phones report it ("12·a1b2c3d4"), or a browser and system ("safari 26 · ios 26") */
  key: string;
  /** Phones whose latest day in the period ran this release or browser, each counted once (decision 0400) */
  phones: number;
  launches: number;
  /** Launch to the first screen */
  launchMs: UsageTiming;
  /** Frames drawn while the study card, screens and the library moved, and of them the ones drawn late */
  frames: { total: number; slow: number };
  problems: Record<HealthProblem, number>;
}

/** One fault as phones reported it, over the period */
export interface HealthFault {
  kind: FaultKind;
  name: string;
  where: string;
  count: number;
  /** Phone-days: a phone counts once for each day it met the fault (decision 0400) */
  phones: number;
  /** Release generations it happened on, newest first; 0 when the phone could not tell */
  generations: number[];
  /** Browsers and systems it happened on, the most phone-days first */
  platforms: string[];
}

/** GET /api/v1/admin/fault-reports: what one fault looked like on learners' phones, newest first (decision 0481) */
export interface FaultExample {
  /** When it happened */
  at: number;
  email: string;
  generation: number;
  /** Sent with Report an issue */
  reported: boolean;
  /** The error's message with anything that could be the learner's words taken out */
  message: string;
  /** Places in that release's own scripts, file:line:column, the innermost first */
  frames: string[];
  /** The learner's last actions before it: seconds before the fault and the counter, the latest last */
  trail: [number, string][];
  context: Pick<UsageContext, 'release' | 'platform' | 'standalone' | 'interfaceLanguage' | 'browser' | 'os'>;
}

/** One phone's day in a person's last 7 days: counts only, never a card, rating or note (decisions 0011, 0482) */
export interface PersonDay {
  day: string;
  sessions: number;
  activeMinutes: number;
  /** The screens opened most, with how often */
  screens: [string, number][];
  faults: number;
  release?: string;
  /** Browser and system, as the Worker read them from the upload */
  device?: string;
}

/** GET /api/v1/admin/users/:id/activity: what one person did and met in the last 7 days (decision 0482) */
export interface PersonActivity {
  /** Newest first, one entry a phone and day */
  days: PersonDay[];
  /** Their fault reports, newest first, with the fault each one is */
  reports: (FaultExample & { kind: FaultKind; name: string; where: string })[];
}

/** Report an issue (0150). No identifiers or diagnostics for anonymous counts. */
export type IssueDetails = Pick<
  UsageContext,
  'platform' | 'release' | 'interfaceLanguage' | 'standalone' | 'browser' | 'os'
> & { faults?: UsageFault[] };
export interface IssueAttempt {
  at: number;
  email: string | null;
  details: IssueDetails | null;
  total: number;
}

/** The message a learner explicitly sent, separate from usage and the tap that opened the form. */
export const ISSUE_MESSAGE_LIMIT = 1600;
/** Months a report is kept before the daily cleanup removes it (decision 0491); taps are kept three */
export const ISSUE_REPORT_MONTHS = 13;
/** A screenshot sent with a report: a JPEG as base64, at most this many characters (about 300 KB of picture) */
export const ISSUE_PICTURE_LIMIT = 400_000;
/** Days a report's screenshot is kept; the message stays ISSUE_REPORT_MONTHS (decision 0523) */
export const ISSUE_PICTURE_DAYS = 60;
export interface IssueReport {
  /** The report's own key, which names its picture */
  id: string;
  at: number;
  email: string;
  message: string;
  /** A screenshot is still kept for it */
  picture: boolean;
  /** The app and device the phone told, only when its usage sharing was on (decision 0523) */
  details: IssueDetails | null;
}

/** GET /api/v1/admin/issue-reports: the kept reports, newest first, a page at a time (decision 0491) */
export interface IssueReportsPage {
  reports: IssueReport[];
  /** Pass back as `before` for the next page; null on the last one */
  next: string | null;
}

/** GET /api/v1/admin/health: how releases run on learners' phones (decision 0116) */
export interface HealthReport {
  alerts?: import('./alerts.ts').AlertReport;
  cleanup?: { finishedAt: number | null; deleted: Record<string, number>; overdue: boolean };
  attempts: IssueAttempt[];
  /** The first page of the kept reports, whatever the period (decision 0491) */
  reports: IssueReportsPage;
  days: number;
  /** First day included, YYYY-MM-DD */
  from: string;
  /** Phones record fault details: the switch on this page */
  diagnostics: boolean;
  /** Newest release first */
  releases: HealthRow[];
  /** The most phones first */
  platforms: HealthRow[];
  /** The most frequent first, at most 50 */
  faults: HealthFault[];
  /** From each phone's latest day in the period */
  storage: {
    phones: number;
    /** Less than a tenth of what the browser allows this site is left */
    nearlyFull: number;
    /** The browser has not promised to keep this site's data when the phone runs short of space */
    notPersisted: number;
    /** iPhones in a browser tab: Safari may delete a site's data after 7 days without a visit */
    iphoneTab: number;
    /** A newer release found by the phone waits for this */
    waiting: Record<NonNullable<UsageContext['updateWaits']>, number>;
  };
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
