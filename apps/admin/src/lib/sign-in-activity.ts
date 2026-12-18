/**
 * Sign-in activity on Overview (decision 0014): the last 14 UTC days as a table with one row per event and one
 * column per day, oldest on the left, so a person reads each event across time. Events are grouped by what they
 * are about; an event with no count in the period is named under the table instead of filling a row with zeros.
 */
import type { SecurityEvent, SecurityReport } from '@fluent/shared/api';
import { formatMonth } from './format.ts';

const EVENT_LABELS: Record<SecurityEvent, string> = {
  'invitation.created': 'Invitations created',
  'invitation.used': 'People who joined by invitation',
  'invitation.notValid': 'Unrecognised invitation codes',
  'invitation.extraGiven': 'Members granted extra invitations',
  'invitation.seatTaken': 'Seats taken',
  'invitation.seatsFull': 'Invitations that filled up',
  'code.withoutInvitation': 'New email requests without an invitation',
  'google.withoutInvitation': 'New Google accounts refused without an invitation',
  'code.sentExisting': 'Codes to existing accounts',
  'code.sentNew': 'Codes to new addresses',
  'account.created': 'New accounts',
  'code.refusedByCheck': 'Stopped by the human check',
  'code.browserLimit': 'Browsers that tried a third address',
  'code.limited': 'Slowed by limits',
  'code.newAddressCapReached': 'New addresses over the daily cap',
  'code.signUpPaused': 'New addresses while paused',
  'code.invitationOnly': 'New addresses while invite only',
  'code.blockedAccount': 'Blocked addresses asking for codes',
  'verify.wrongCode': 'Wrong codes entered',
  'email.failed': 'Emails that failed to send',
  'email.quotaReached': 'Codes refused: Resend’s daily or monthly quota used up',
  'google.signedIn': 'Google sign-ins',
  'google.cancelled': 'Google sign-ins cancelled',
  'google.unverified': 'Google accounts without a confirmed address',
  'google.signUpClosed': 'New Google accounts while sign-ups are paused',
  'google.blocked': 'Blocked accounts trying Google',
  'google.failed': 'Google sign-ins that failed'
};

/** Every event belongs to one group; a test keeps it that way when an event is added */
export const ACTIVITY_GROUPS: { title: string; events: SecurityEvent[] }[] = [
  {
    title: 'Invitations',
    events: [
      'invitation.created',
      'invitation.used',
      'invitation.notValid',
      'invitation.extraGiven',
      'invitation.seatTaken',
      'invitation.seatsFull',
      'code.withoutInvitation',
      'google.withoutInvitation'
    ]
  },
  { title: 'Accounts', events: ['account.created'] },
  {
    title: 'Email codes',
    events: ['code.sentExisting', 'code.sentNew', 'verify.wrongCode', 'email.failed', 'email.quotaReached']
  },
  {
    title: 'Stopped or slowed',
    events: [
      'code.refusedByCheck',
      'code.browserLimit',
      'code.limited',
      'code.newAddressCapReached',
      'code.signUpPaused',
      'code.invitationOnly',
      'code.blockedAccount'
    ]
  },
  {
    title: 'Google',
    events: [
      'google.signedIn',
      'google.cancelled',
      'google.unverified',
      'google.signUpClosed',
      'google.blocked',
      'google.failed'
    ]
  }
];

export interface ActivityRow {
  event: SecurityEvent;
  label: string;
  /** One count per day, in the order of `days` */
  counts: number[];
  total: number;
}

/** A day's column: its date, under the month's name where a month starts */
export interface DayColumn {
  day: string;
  date: number;
  month: string;
  monthStarts: boolean;
}

export interface ActivityTable {
  /** UTC days, oldest first */
  days: DayColumn[];
  groups: { title: string; rows: ActivityRow[] }[];
  /** Labels of the events that did not happen in the period */
  quiet: string[];
}

export function activityTable(report: Pick<SecurityReport, 'days'>): ActivityTable {
  const days = [...report.days].sort((a, b) => a.day.localeCompare(b.day));
  const quiet: string[] = [];
  const groups = ACTIVITY_GROUPS.map(({ title, events }) => ({
    title,
    rows: events.flatMap((event) => {
      const counts = days.map((d) => d.events[event] ?? 0);
      const total = counts.reduce((n, c) => n + c, 0);
      if (!total) {
        quiet.push(EVENT_LABELS[event]);
        return [];
      }
      return [{ event, label: EVENT_LABELS[event], counts, total }];
    })
  })).filter((g) => g.rows.length);
  const columns = days.map(({ day }, i) => ({
    day,
    date: Number(day.slice(8)),
    month: formatMonth(day),
    monthStarts: i === 0 || day.slice(0, 7) !== days[i - 1]!.day.slice(0, 7)
  }));
  return { days: columns, groups, quiet };
}
