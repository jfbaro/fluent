# 0537 Sign in shows a passkey only where one was turned on, and Fluent asks once after signing in

**Accepted** on 23 December 2026, on the owner's request. Amends [0534](0534-passkeys-for-learners.md): where the button
shows, how someone gets their first passkey, and how it is named.

**Why.** The owner tapped "Sign in with a passkey" on an iPhone that had none. The iPhone answered with its own sheet: no
passkeys saved, scan a QR code or use a security key. Nothing on that sheet leads anywhere for someone without a passkey
(R516). And the only way to get one was four taps into Settings, under a word few people know.

**Decision.**

- **No passkey, no button.** Sign in shows it, first, only on a phone where a passkey was turned on or used. Any other
  phone shows Google and the email code, and says nothing about passkeys.
- **Asked once, after signing in.** With the first card already on screen, a sheet asks whether to sign in with Face ID
  next time: Turn on or Not now. It comes once per phone, and never where the phone cannot keep a passkey. Settings,
  Account & data, Passkeys stays the place to do it later or undo it.
- **Never in the way of the first card.** The card comes first and the sheet after it. Until Turn on is tapped, Fluent
  asks nothing of the network and opens nothing of the phone's. The gesture demonstration waits for the answer, so two
  things never ask for attention at once.
- **In the phone's own words.** An iPhone says Face ID or Touch ID, whichever it has, on the question and on Sign in.
  Anywhere else the question says your fingerprint, face or PIN, and Sign in calls it a passkey, the word
  [Google asks sites to use](https://developers.google.com/identity/passkeys/ux/communicating-passkeys) and Android shows
  in its own dialog. This replaces 0534's rule never to say how the phone checks.

**Why right after signing in.** Google's guidance for passkeys is to offer one then, and to offer one again to somebody
who came to a new device and signed in another way
([user journeys](https://developers.google.com/identity/passkeys/ux/user-journeys),
[checklist](https://web.dev/articles/passkey-checklist)). It is also the only moment that works without asking the
person to sign in twice: a passkey can be made only in the ten minutes after a sign-in, and a first round can take longer.

**A new phone, or a cleared browser.** A page cannot ask silently whether the phone holds a passkey, so there the button
is missing even when the person's password manager brought the key along. They sign in once with Google or a code, and are
asked again. If the key is already there the phone says so, Fluent makes no second one, and the button shows from then
on. Nobody is locked out: only an account that already opens with Google or a code can make a passkey.

**How it knows the name.** A page is never told what lock a phone has. Every iPhone whose screen is more than twice as
tall as wide has Face ID; the iPhone SE and the iPhone Duo (September 2026) are wider and have Touch ID. An iPad of one
shape may have either, so it gets the general words. A new shape of iPhone could one day get the wrong name on the
button; the passkey would work all the same, and `apple-unlock.ts` is the one place to correct.

**Not done.**

- **The passkey inside the keyboard's suggestions**, which would show only to someone who has one. On an iPhone it has
  a record of faults on the screen people sign in with: no suggestion in Safari before iOS 26.3
  ([report](https://developer.apple.com/forums/thread/814044)), Face ID asked twice in Chrome
  ([report](https://developer.apple.com/forums/thread/813792)), a sign-in that stops when opened from the Home Screen
  ([report](https://developer.apple.com/forums/thread/815784)). It would also ask the Worker for a question at every
  visit to the email screen, out of the 60 an hour that a network has. It saves one code, once per phone. Worth another
  look when it can be tried on real phones.
- **Making a passkey without asking.** Browsers allow it only after a password, which Fluent does not have
  ([guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/security/passkey-conditional-create)).
- **Admin keeps its quiet line** (0535). Its only other way in is Google, so with Google unavailable a new browser would
  have no way to use the administrator's passkey.

**Trade-offs.** Someone who says Not now is not asked again on that phone. A private tab forgets the answer and the
button when it closes, so it asks each time. A passkey deleted in the phone's own settings still shows the button here,
because the phone tells nobody; Google and the code are right under it.

**Cost.** No migration, no request before the tap and no new service. The learner's scripts go from 214.8 to 215.6 KB
gzipped, and their budget from 215 to 216: the question and its words in four languages. The launch budget does not
change. Four daily counts with no identity: asked, turned on, put off, not finished.
