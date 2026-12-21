/** What the sign-up switch on Overview says (decision 0045) */
import type { SecurityReport } from '@fluent/shared/api';
import { invitations as text } from '../invitation-copy.ts';
import { formatDate } from '../format.ts';

/** What the switch means right now */
export function signUpSummary(r: SecurityReport): string {
  if (r.signUp === 'invitations') return text.current;
  if (r.signUp === 'paused')
    return 'New people are told, kindly, to try again later. Everyone with an account, and anyone you add under People, signs in and studies as usual.';
  if (r.signUpInForce === 'invite')
    return `${r.google ? 'Anyone can create an account with Google. ' : ''}Email codes are relayed through this console, so only people you add under People get one until email delivery is on.`;
  return `Anyone can create an account with ${r.google ? 'Google or ' : ''}a code sent to their address. Block someone under People.`;
}

/** When the switch last changed, and by whom */
export function signUpChange(r: SecurityReport): string {
  if (r.signUp === 'invitations') return [formatDate(r.signUpChangedAt), r.signUpChangedBy].filter(Boolean).join(' · ');
  const by = r.signUpChangedBy ? ` by ${r.signUpChangedBy}` : '';
  return `${r.signUp === 'paused' ? 'Paused' : 'Opened'} ${formatDate(r.signUpChangedAt)}${by}.`;
}
