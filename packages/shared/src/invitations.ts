/**
 * Invitations as both apps and the Worker read them (decisions 0157 and 0212): the rules, an invitation and its
 * status, and the twelve digits of a code typed or pasted.
 */
import type { InterfaceLanguage, SignUpChoice } from './api.ts';
export interface InvitationRules {
  initial: number;
  days: number;
  window: number;
  award: number;
  cap: number;
}
export function validRules(value: unknown): value is InvitationRules {
  if (!value || typeof value !== 'object') return false;
  const r = value as InvitationRules;
  return (
    Object.keys(value).length === 5 &&
    [r.initial, r.days, r.window, r.award, r.cap].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 100) &&
    r.initial <= r.cap &&
    r.days >= 1 &&
    r.days <= r.window &&
    r.window <= 90
  );
}
export interface Invitation {
  id: string;
  code: string;
  language: InterfaceLanguage;
  note: string | null;
  created: number;
  expires: number;
  cancelled: number | null;
  seats: number;
  taken: number;
  people: { blocked?: boolean; id: string; email: string; used: number }[];
}
export interface Invitations {
  mode: SignUpChoice;
  available: number;
  earned: number | null;
  items: Invitation[];
  more: boolean;
}
export type InvitationStatus = 'valid' | 'paused' | 'invalid' | 'used' | 'expired' | 'full' | 'cancelled';
export function invitationDigits(text: string): string {
  const digits = /(?:^|[^0-9])([0-9]{4}[\s-]?[0-9]{4}[\s-]?[0-9]{4})(?![0-9])/.exec(text);
  return digits?.[1]?.replace(/\D/g, '') ?? '';
}
export function groupedCode(code: string) {
  return code.match(/.{1,4}/g)?.join(' ') ?? '';
}
export function invitationStatus(
  i: Pick<Invitation, 'seats' | 'taken' | 'cancelled' | 'expires'>,
  now: number
): InvitationStatus {
  if (i.cancelled !== null) return 'cancelled';
  if (i.taken >= i.seats) return i.seats === 1 ? 'used' : 'full';
  if (i.expires <= now) return 'expired';
  return 'valid';
}
