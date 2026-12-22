# 0029 Learners sign in with Google or an email code; the admin with Google only

**Status.** Accepted and built. Learners can add a passkey since [0534](0534-passkeys-for-learners.md). `/admin` accepts sessions signed in with
Google and, since [0535](0535-passkeys-for-the-admin.md), with a passkey made for it; how, and the break-glass
window for email codes, are in [0022](0022-sign-in-with-google.md).

**Context.** Email codes cannot be emailed without a sending domain, so today an admin relays them
([0008](0008-sign-in-code-delivery.md)). Google confirms an address for free ([0022](0022-sign-in-with-google.md)).
An admin account is the most valuable account to protect.

**Decision.**

- **Learners**: Continue with Google, and email code as the second way in, for people without a Google account.
- **Admin** (`/admin`): Continue with Google only. No email code form.

**Consequences.**

- An admin who loses access to their Google account cannot sign in to the admin, except through the break-glass
  window the owner opens from the Mac (`npm run admin:break-glass`). The owner's Google account is the root of
  trust.
- The admin no longer depends on the code relay it runs itself.
- The admin passkey in the backlog would come in addition to Google, not instead of it.
