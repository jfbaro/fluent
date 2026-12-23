# 0534 A learner can sign in with a passkey

**Accepted** on 22 December 2026, on the owner's request. Where the button shows, the question after a sign-in and the
name it goes by are now in [0537](0537-face-id-asked-once-after-signing-in.md). Extends
[0022](0022-sign-in-with-google.md) and [0029](0029-sign-in-methods.md). Admin has its own record,
[0535](0535-passkeys-for-the-admin.md).

**Why.** Someone who signed out had to repeat Google or wait for a code. A passkey is a key that the phone or its
password manager keeps: the phone checks who is holding it, and nothing has to be typed. It is free, it works in the
installed app on iPhone and Android, and it cannot be given away on a false site, because the browser only offers it at
the address it was made for.

**Decision.**

- **An extra way in, never the only one.** Google and the email code stay. A passkey can only be made by an account that
  already exists and is signed in, so it opens no new account and changes nothing about sign-up, invitations or pauses.
- **Made and removed in Settings, Account & data, Passkeys.** The list says where each key is kept, when it was made
  and when it was last used. An account keeps up to ten. Removing asks first.
- **The person proves who they are first.** Making or removing a key needs a sign-in from the last ten minutes, by any
  of the three ways. An older session is sent to Sign in and comes straight back. Using the app does not count, so a
  phone left unlocked on a table cannot be given a key that outlives it.
- **Asked for only on a tap.** Nothing opens the phone's dialog by itself: not the launch, not the Sign in screen, not
  the email field. The first card never waits for it, with no network or an ended session either.
- **Where it shows.** On a phone that has used a passkey here, it is the first button on Sign in. On another phone that
  can keep one it is a quiet line under the other ways. Where the browser or the phone cannot (no screen lock, an old
  system), there is no button, no note and no request.
- **We never say how the phone checks.** iPhone and Android choose it, and it may be a face, a finger or a code. The
  copy says "the same way you unlock it".

**How it works.** [SimpleWebAuthn](https://simplewebauthn.dev) 14.2.1 checks the answers in the Worker (MIT, maintained,
runs on Web Crypto, no Node code). The browser side is ours, under a kilobyte: the conversion between text and bytes,
and the exchange with the Worker. It imports nothing that changes with the app, so an update does not fetch it again.

| What | Rule |
| --- | --- |
| Name the key belongs to | The site's own host, from `PUBLIC_ORIGIN`. At any other address, or a bare number, passkeys are off |
| Origin | Exactly the site's own, compared by the server |
| Question | 32 random bytes, kept as a fingerprint for five minutes, deleted by its first answer, right or wrong. One asked to make a key is tied to the account and never signs in |
| Person | The phone must report that it verified the person, when making the key and each time |
| Account | The answer names the account (a one-way fingerprint) and must match the key's own account and app |
| Use count | When a key counts its uses, a count that does not go up is refused |
| Attempts | 60 questions an hour per network, 30 changes an hour per account, after the edge limiter |

The Worker keeps the public half only (`passkeys`, migration 0021). It asks for no attestation, so it learns the name of
the password manager from the key's public model number and nothing about the device.

**Staging and production.** Staging's host is inside production's (`staging.fluent.barolab.dev`), so a page on staging
could ask a phone for production's key. Production refuses it, because the signed origin is staging's. The two have
different databases, so the other way round finds no key. A test covers both.

**Removing a key.** The account's own store deletes the key and ends every session that key opened, in one step, except
the one asking. A sign-in that was half way when the key was removed is refused. The phone's password manager may
still show the key: the next try says it was removed, and tells the browser to stop offering it where it can.

**Admin.** An administrator's learner passkey opens the learner app only. Admin refuses that session, during the
break-glass window too.

**What is not kept.** The question, the answer, the address and the reason of a refusal stay out of logs. Overview gets
four daily counts with no identity: created, removed, signed in, refused. The privacy policy says what is stored.

**Trade-offs.** A key belongs to its address: if Fluent moves to another domain, people make new ones. A synced passkey
is as safe as the person's Apple or Google account. A phone that cannot keep keys does not show the list either, so
someone who lost a phone removes its key from another phone that can.

**Cost.** One migration that only adds, two columns in the learner store's sessions, and no new service. A sign-in
with a passkey writes a question, a use and the session. The learner's scripts go from 211.4 to 214.5 KB gzipped, and
their budget from 213.75 to 215: the screen, the four languages and the button. The launch budget does not change.

**Not done.** Offering the passkey inside the keyboard's suggestions as the email field opens: it would ask the server
for a question on every visit to Sign in, and the request was for a dialog only after a tap.
