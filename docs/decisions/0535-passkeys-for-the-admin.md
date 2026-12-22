# 0535 An administrator can sign in with a passkey

**Accepted** on 22 December 2026, on the owner's request. Extends [0022](0022-sign-in-with-google.md),
[0029](0029-sign-in-methods.md) and [0534](0534-passkeys-for-learners.md), whose rules for keys, questions and sites hold
here too.

**Why.** The admin took Google only, so every new session went through Google's pages. A passkey made for the admin opens
it from the same computer or phone in one step, and cannot be given away on a false page. Google stays: it is how an
administrator starts, and how they get back in.

**Decision.**

- **Two apps, two keys.** A key opens the app it was made in and nothing else, even for one person who has both. The
  phone files them apart and shows the admin's as "address (Admin)". The other app refuses it and says which one it opens.
- **The first key comes straight after Google.** Making one needs an administrator, now, who signed in with Google in the
  last ten minutes. Another can be made after signing in with a key of the admin, while one is left.
- **Never from the emergency window.** `npm run admin:break-glass` opens the admin to an email code for a short time. A
  session like that can see the keys and remove a lost one, but it never makes one, so an hour's access cannot leave a
  permanent way in.
- **The role is checked at every step.** At each request, at each sign-in, and again as a key is written. Someone who
  becomes a learner loses the admin's keys and every session they opened, in one step. Made an administrator again, they
  start from Google again. Their learner passkeys go on.
- **Your passkeys, the last section of the admin.** It lists where each key is kept, when it was made and last used. Making
  and removing one is written to the audit log with the address and the key's public ID. When the sign-in is older than ten
  minutes the page asks for Google or a passkey, and comes back to itself.
- **Offered only where it works.** On a browser that has used one, the passkey leads the admin's Sign in. On another that
  can keep one it is a line under Google. Elsewhere the screen is the one it was, and nothing is asked of the server.

**How it works.** The same Worker code answers both apps, with the app as an argument that comes from the route and never
from the request: `/api/v1/auth/admin-passkey` to sign in, `/api/v1/admin/passkeys` for the keys, behind the admin's own
check. A session opened this way is known as `admin-passkey`, and the admin takes it as it takes `google`. Owner alerts,
which asked for a Google session, take it too. It is the usual cookie, so the learner app is signed in with the same
account, as it is after Google.

**Trade-offs.** A synced key is as safe as the Apple or Google account that keeps it. For the owner that is the account that
already opened the admin. An administrator without a working Google account cannot make a first key, on purpose: the
emergency window stays the way in for that.

**Cost.** No migration beyond 0021, which has the app in both tables, and no new service. The admin's scripts go from 75.2
to 77.5 KB gzipped, and their budget from 77 to 78: a section, the browser side of passkeys and a second button. The admin
opens online only, so no first card waits for it.

**Not done.** Admin sessions shorter than the learner's 180 days, an older idea in the backlog. It would change every
administrator's sign-in, not only this one, so it needs a decision of its own.
