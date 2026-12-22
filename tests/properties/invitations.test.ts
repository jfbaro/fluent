/**
 * Properties of invitations (decisions 0157 and 0212): days of use earn a member invitations exactly as the rules say,
 * at most once a day and never past the cap, and a code is read the same however it was typed or pasted.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  groupedCode,
  invitationDigits,
  validRules,
  type InvitationRules
} from '../../packages/shared/src/invitations.ts';
import { nextVisit, type VisitBalance } from '../../worker/src/sign-in/invitation-days.ts';
import { runs } from './property-runs.ts';

/** Rules an owner can save: the admin refuses any that `validRules` refuses */
const rules: fc.Arbitrary<InvitationRules> = fc
  .record({
    cap: fc.integer({ min: 0, max: 100 }),
    window: fc.integer({ min: 1, max: 90 }),
    award: fc.integer({ min: 0, max: 100 }),
    initialShare: fc.double({ min: 0, max: 1, noNaN: true }),
    daysShare: fc.double({ min: 0, max: 1, noNaN: true })
  })
  .map(({ cap, window, award, initialShare, daysShare }) => ({
    initial: Math.floor(cap * initialShare),
    days: Math.max(1, Math.ceil(window * daysShare)),
    window,
    award,
    cap
  }));

/** One day in a member's life: a visit after some days, and sometimes invitations sent or the balance changed */
const visit = fc.record({
  gap: fc.oneof(fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 120 })),
  spend: fc.integer({ min: 0, max: 3 })
});

describe('days of use that earn invitations (decision 0212)', () => {
  it('grants exactly when enough days fall in the window since the last grant, once a day, never past the cap', async () => {
    await fc.assert(
      fc.asyncProperty(rules, fc.array(visit, { maxLength: 80 }), async (r, visits) => {
        expect(validRules(r)).toBe(true);
        let account: VisitBalance = { day: null, bits: '0', balance: r.initial };
        /** The days of use since the last grant, the model */
        let used: number[] = [];
        let day = 20_000;
        for (const v of visits) {
          day += v.gap;
          const next = nextVisit(account, day, r);
          if (account.day !== null && account.day >= day) {
            // The same day again earns nothing and changes nothing
            expect(next).toBeNull();
            continue;
          }
          expect(next).not.toBeNull();
          used.push(day);
          const inWindow = used.filter((d) => d > day - r.window).length;
          const room = Math.max(0, r.cap - account.balance);
          const expected = inWindow >= r.days ? Math.min(r.award, room) : 0;
          expect(next!.grant).toBe(expected);
          expect(account.balance + next!.grant <= Math.max(r.cap, account.balance)).toBe(true);
          if (next!.grant > 0) used = [];
          account = { day, bits: next!.bits, balance: Math.max(0, account.balance + next!.grant - v.spend) };
        }
      }),
      runs(500)
    );
  });
});

describe('an invitation code typed or pasted', () => {
  const code = fc.string({ unit: fc.constantFrom(...'0123456789'), minLength: 12, maxLength: 12 });
  const separator = fc.constantFrom('', ' ', '-', '\t');
  const words = fc.string({ unit: fc.constantFrom(...'abc :,.!\n(é'), maxLength: 20 });

  it('reads the same twelve digits from any spacing and any words around them (C-SIGNIN-08)', async () => {
    await fc.assert(
      fc.asyncProperty(code, separator, separator, words, words, async (digits, s1, s2, before, after) => {
        const typed = `${digits.slice(0, 4)}${s1}${digits.slice(4, 8)}${s2}${digits.slice(8)}`;
        expect(invitationDigits(`${before}${typed}${after}`)).toBe(digits);
        expect(invitationDigits(groupedCode(digits))).toBe(digits);
        expect(groupedCode(digits).replace(/ /g, '')).toBe(digits);
      }),
      runs(500)
    );
  });

  it('finds twelve digits or nothing, never part of a longer number', async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ unit: fc.constantFrom(...'0123456789 -ab'), maxLength: 40 }), async (text) => {
        const digits = invitationDigits(text);
        expect(digits === '' || /^[0-9]{12}$/.test(digits)).toBe(true);
        if (digits) expect(text.replace(/[\s-]/g, '')).toContain(digits);
      }),
      runs(1000)
    );
  });
});
