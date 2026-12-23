/**
 * Finds people by part of their address among any number of accounts (decision 0573). Addresses that begin with the
 * text come first, straight from the address index. The rest are looked through newest first in small slices, so a
 * search never holds the database that learners are using for longer than a slice.
 */
import type { UserView } from '@fluent/shared/api';
import type { Env } from '../env.ts';
import { ADMIN_PAGE, pageOf } from './admin-pages.ts';

/** Accounts one slice looks through, about 20 ms of the database */
const SLICE = 20_000;
/** Slices one request goes through before it hands over where it stopped. The admin asks for the rest. */
const SLICES = 10;

const PERSON = 'id,email,role,status,country,created_at AS createdAt,last_seen_at AS lastSeenAt';
const NEWEST = 'ORDER BY created_at DESC,id DESC';

type Position = [createdAt: number, id: string];
const positionOf = (u: Pick<UserView, 'createdAt' | 'id'>): Position => [u.createdAt, u.id];

/** `where` narrows the accounts, with its `values` bound; `before` is where the page before this one stopped */
export async function searchPeople(
  env: Env,
  text: string,
  { where, values }: { where: string; values: number[] },
  before: Position | null
): Promise<{ users: UserView[]; next: string | null }> {
  // The index ignores case, as the addresses do. Nothing sorts after U+10FFFF, so this is every address with that start.
  const start = [text, text + '\u{10ffff}'];
  const { results: beginning } = await env.DB.prepare(
    `SELECT ${PERSON},${where} AS wanted FROM users WHERE email>=? AND email<? LIMIT ?`
  )
    .bind(...values, ...start, ADMIN_PAGE + 1)
    .all<UserView & { wanted: number }>();
  // With more than a page of them, looking newest first fills the page as quickly
  const few = beginning.length <= ADMIN_PAGE;
  const users: UserView[] =
    few && !before
      ? beginning
          .filter((u) => u.wanted)
          .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1))
          .map(({ wanted: _, ...user }) => user)
      : [];

  // Not LIKE: every character is read as itself, and D1 refuses a LIKE pattern over 50 bytes (0401)
  const found = `instr(lower(email),?)>0${few ? ' AND NOT (email>=? AND email<?)' : ''}`;
  let from: Position | null = before ?? [Number.MAX_SAFE_INTEGER, ''];
  for (let slice = 0; from && slice < SLICES && users.length < ADMIN_PAGE; slice++) {
    const room = ADMIN_PAGE - users.length;
    const accounts = `FROM users WHERE (created_at,id)<(?,?) AND ${where} ${NEWEST}`;
    const at: Position = from;
    const [matches, end] = await env.DB.batch<UserView>([
      env.DB.prepare(`SELECT * FROM (SELECT ${PERSON} ${accounts} LIMIT ${SLICE}) WHERE ${found} LIMIT ?`).bind(
        ...at,
        ...values,
        text,
        ...(few ? start : []),
        room + 1
      ),
      env.DB.prepare(`SELECT created_at AS createdAt,id ${accounts} LIMIT 1 OFFSET ${SLICE - 1}`).bind(...at, ...values)
    ]);
    const page = pageOf(matches!.results, room, positionOf);
    users.push(...page.items);
    if (page.next) return { users, next: page.next };
    const last = end!.results[0];
    from = last ? positionOf(last) : null;
  }
  return { users, next: from && from.join('.') };
}
