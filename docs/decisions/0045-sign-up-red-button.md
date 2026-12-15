# 0045 A red button pauses sign-ups, and the person turned away is told kindly

**Status.** Accepted, amended by [0136](0136-sign-in-takes-a-cancel-calmly-and-a-new-account-opens-at-once.md) (no "rain check" line). Amends the sign-up modes of [0014](0014-open-sign-up-and-abuse-protection.md).

**Context.** The owner wants one obvious control that stops new accounts at once, while everyone who already uses
Fluent keeps going. Sign-up had three small chips with no confirmation: Open, Paused and Invite only. Paused and
Invite only did the same thing on the server. A code sent just before pausing still created an account when it was
entered, and a new Google account was refused with a red error that read like the person's own mistake.

**Decision.**

- Admin › Overview opens with a **Sign-ups** card: the state in large type (Open, or Paused in red), what it means,
  when it last changed and by whom, and one button: the red **Pause sign-ups**, or **Resume sign-ups**. Both ask
  for confirmation and say what will happen.
- The switch has two positions, open and paused, stored where sign-up already was: the `signUp` row of
  `app_settings` in D1, with its `updated_at` and `updated_by`. No new migration. A stored `invite` reads as paused.
  Invite only remains only as what applies to email codes while an admin relays them.
- While paused, no sign-in creates an account: not a code request, not a code entered after the switch, not Google.
  Existing accounts, including people added under People, sign in and study as usual.
- Someone turned away by Google, or by a code entered after the switch, sees a calm screen in the interface
  language (English, Brazilian Portuguese, Spanish or French from the browser, English otherwise): sign-ups are
  paused, nothing went wrong on their side, try again later, plus one line teaching "rain check". A button takes
  them back to sign in, for someone who already uses Fluent with another account.
- A code request from a new address still gets the same answer as any other, so it never tells whether an address
  has an account ([0014](0014-open-sign-up-and-abuse-protection.md)). Instead the sign-in screen says sign-ups are
  paused, and the code screen says codes go only to addresses that already have an account.

**Why.** One switch with two positions is what the owner asked for, and a confirmation makes it hard to press by
accident. Invite only changed nothing but a sentence. Checking again when a code is entered closes the gap between
sending a code and using it. A kind no in the person's language does not read as their fault, and a lesson in an
English expression suits an app that teaches them.

**Costs.** A code entered for a new address reads the settings row once more. Installed apps show the old error
line until they update.
