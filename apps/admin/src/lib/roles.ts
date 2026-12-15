/**
 * What the admin asks before it changes who is an administrator (decision 0133): the full address, the role now, the
 * role after and what that means. Block has its own question in People.
 */
import type { UserView } from '@fluent/shared/api';

type Role = UserView['role'];

const ROLE_NAMES: Record<Role, string> = { learner: 'learner', admin: 'administrator' };

/** What an administrator can do, said where one is made */
const ADMIN_CAN =
  'They will see every account, pass on sign-in codes, block people, pause sign-ups, decide on submissions and republish releases.';

/** The question before `email`, now `from`, becomes `to` */
export function roleQuestion(email: string, from: Role, to: Role): string {
  return to === 'admin'
    ? `Make ${email} an administrator?\n\nNow: ${ROLE_NAMES[from]}. ${ADMIN_CAN}`
    : `Make ${email} a learner?\n\nNow: ${ROLE_NAMES[from]}. They lose access to the admin at once and keep studying as before.`;
}

/** The question before `email` is invited as an administrator; a learner's invitation needs none */
export function inviteQuestion(email: string): string {
  return `Invite ${email} as an administrator?\n\n${ADMIN_CAN}`;
}
