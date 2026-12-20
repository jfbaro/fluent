/**
 * What the admin asks before it changes who is an administrator (decision 0185): the full address, the role now, the
 * role after and what that means. Block has its own question in People.
 */
import { wording } from './wording.ts';
import type { UserView } from '@fluent/shared/api';

type Role = UserView['role'];

/** What an administrator can do, said where one is made */
const ADMIN_CAN = wording.powers;

/** The question before `email`, now `from`, becomes `to` */
export function roleQuestion(email: string, _from: Role, to: Role): string {
  return to === 'admin' ? wording.promote(email, ADMIN_CAN) : wording.demote(email);
}

/** The question before `email` is invited as an administrator; a learner's invitation needs none */
export function inviteQuestion(email: string): string {
  return wording.invite(email, ADMIN_CAN);
}
