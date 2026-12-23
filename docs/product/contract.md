# What Fluent promises

One sentence for each thing a learner or an administrator can count on. The [requirements](requirements.md)
describe the app in detail; this list says what must never stop being true, and which tests prove it
([0514](../decisions/0514-the-contract.md)).

**How a promise is proved.** Each has an ID. The tests that prove it carry the ID, so `npm run test:browser -- --grep
@C-STUDY-01` runs them.

| Proof | What it is | How the test carries the ID |
| --- | --- | --- |
| journey | A browser test that does what a person does, in Chrome and Safari | The tag `@C-AREA-NN` |
| frames | A journey that also watches the motion itself: every frame, or where each movement starts and ends | The tags `@C-AREA-NN` and `@frames` |
| rule | A property test, on generated cases | The name ends with `(C-AREA-NN)` |

A pull request fails when a promise lacks one of its proofs, or a test points to a promise that is not here. Full
fails when a promise's journeys did not pass in both browsers, a skipped one included.

**Changing it.** A change in what Fluent does changes its sentence here and its test in the same pull request. A new
promise takes the next number of its area. A promise that leaves takes its tests with it, and its number is never used
again. No test can show how something feels on a real phone: the [iPhone script](../quality/iphone-script.md) covers that.

Library, Progress and Settings have journeys but no promises here yet, except where another area needs them.

## Study

| ID | Promise | Proof |
| --- | --- | --- |
| C-STUDY-01 | A tap, Space or Enter turns the card over and back. Turning never rates. | journey |
| C-STUDY-02 | Missed it, Knew it, Mastered and Hide card work from both faces, by button, swipe and key. | journey |
| C-STUDY-03 | An answer is saved once. If the phone cannot save it, the card stays and Fluent says so. | journey |
| C-STUDY-04 | Undo brings the same card back on the face it left from and takes the answer back. | journey |
| C-STUDY-05 | A drag that is short, reversed or interrupted records nothing. | journey |
| C-STUDY-06 | The card stays under the finger, and leaves from where the finger let go. | frames |
| C-STUDY-07 | Nothing blinks between two cards: the next one is there, opaque, before the last one has gone. | frames |
| C-STUDY-08 | With Reduce Motion nothing travels: cards and results fade where they are. | frames |
| C-STUDY-09 | The learner chooses what each swipe does, and every action keeps exactly one swipe. | journey, rule |
| C-STUDY-10 | Hiding asks first, gives no rating and can be reversed without losing the card’s memory. | journey |
| C-STUDY-11 | Mastered never brings a card back sooner than Knew it, nor Knew it sooner than Missed it. The same answers always give the same dates. | rule |
| C-STUDY-12 | The day brings due cards first, then new ones up to the chosen number, each card once. | journey, rule |
| C-STUDY-13 | A missed card comes back only when the learner asks for it, after the others, at most three times a day. | journey, rule |
| C-STUDY-14 | The count is of different cards answered today. Every answer counts once and Undo takes it back. | journey |
| C-STUDY-15 | Whoever wants more can go on: the goal is never a wall. | journey |
| C-STUDY-16 | New cards come from the topics chosen, at the learner’s level. | journey |
| C-STUDY-17 | Every card starts in English. Translate shows the learner’s language in place and works with no network. | journey |
| C-STUDY-18 | A recording on the phone plays with no network. One that is missing says so and does not take Undo away. | journey |
| C-STUDY-19 | Sound starts by itself only for whoever switched it on, once per card, and stops when the card leaves. | journey |
| C-STUDY-20 | The gesture demonstration plays once, shows the four swipes on the front, answers nothing and stops at a touch. | journey |

## Listen

| ID | Promise | Proof |
| --- | --- | --- |
| C-LISTEN-01 | Listen opens after five different expressions were missed, and says how many are left until then. | journey |
| C-LISTEN-02 | The list plays hands-free: the expression, a silent wait, the meaning, then the next. | journey |
| C-LISTEN-03 | Missed expressions come first, the hardest first, then the catalog. Each is heard once in a pass. | journey, rule |
| C-LISTEN-04 | The place in the list survives leaving, closing the app and having no network. | journey |
| C-LISTEN-05 | Listening rates nothing and sends nothing about the list. | journey |
| C-LISTEN-06 | Previous, Next, Pause and the list move between expressions. | journey |
| C-LISTEN-07 | A new speed applies at once. A new wait and Shuffle apply from the next expression. | journey |
| C-LISTEN-08 | A recording the phone refuses or cuts off is loaded again by itself. If it still fails, Listen says so and Play tries again. | journey |
| C-LISTEN-09 | With no network and nothing downloaded, Listen says what to do, gets ready once back online and waits for Play. | journey |
| C-LISTEN-11 | The player's top bar shows where the listening is in time, an hour at most, and nothing on it moves as it runs. | journey |
| C-LISTEN-10 | A language without recordings is named, with a way to listen in English. | journey |
| C-LISTEN-12 | Listen opens on its player, silent, where it stopped. Until Play nothing sounds, counts as listened or moves the place. | journey |
| C-LISTEN-13 | With Play when opened on, a tap on Listen's tab plays from where it stopped. Nothing else starts it. | journey |

## Sign-in and first open

| ID | Promise | Proof |
| --- | --- | --- |
| C-SIGNIN-01 | A new address becomes an account only by confirming its code. | journey |
| C-SIGNIN-02 | A code works once, expires, and ends after five wrong guesses. | journey |
| C-SIGNIN-03 | A code can be pasted or filled in by the phone, whatever surrounds it. | journey |
| C-SIGNIN-04 | A lost connection lets the learner try the same code again without typing it. | journey |
| C-SIGNIN-05 | Google opens the same account as the email address, only in the app that asked. | journey |
| C-SIGNIN-06 | When Google fails or is closed, the way in by email code is there. | journey |
| C-SIGNIN-07 | While sign-up is paused nobody new gets in, and everyone with an account does. | journey |
| C-SIGNIN-08 | An invitation says who sees the address, and takes a place only when an account is created. | journey, rule |
| C-SIGNIN-09 | A blocked learner is signed out everywhere and gets no code until unblocked. | journey |
| C-SIGNIN-10 | Codes cannot be used to flood an inbox or the site: a human check, a wait and limits per address, browser and network. | journey |
| C-SIGNIN-11 | After signing out, nothing of the last learner is on screen or within Back’s reach. | journey |
| C-SIGNIN-12 | Someone new goes from the welcome to a first card, with nothing asked between signing in and the card. | journey |
| C-SIGNIN-13 | The steps to add Fluent to the Home Screen are the ones of the browser in hand, and are never offered once installed. | journey |
| C-SIGNIN-14 | Fluent never offers reminders. The learner turns them on and off in Settings. | journey |
| C-SIGNIN-15 | A passkey opens the account it was made in, with no address typed, until the learner removes it. | journey |
| C-SIGNIN-16 | Making or removing a passkey needs a recent sign-in. Fluent asks for one and comes back to the same screen. | journey |
| C-SIGNIN-17 | A passkey is asked for only on a tap. Closing the phone's dialog, losing the connection or a phone that keeps none leaves every other way in. | journey |
| C-SIGNIN-18 | Sign in shows a passkey only on a phone where one was turned on. Fluent offers it once per phone after signing in, over the first card and never before it. | journey |

## Progress and privacy

| ID | Promise | Proof |
| --- | --- | --- |
| C-SYNC-01 | A new phone signed in to the account opens with the answers, hidden cards, expressions and notes of the old one. | journey |
| C-SYNC-02 | Whatever happens on the way, all phones of an account end with the same progress. | journey, rule |
| C-SYNC-03 | Fluent says the progress is in the account only when all of it is. | journey, rule |
| C-SYNC-04 | With automatic saving off, nothing leaves the phone until Save now. | journey |
| C-SYNC-05 | When the session has ended, studying goes on and Fluent asks to sign in again. | journey |
| C-SYNC-06 | A new phone waits at most 15 seconds for the account, then lets the learner study. | journey |
| C-SYNC-07 | What the account folds away changes nothing that Study, Listen and Progress show. | journey, rule |
| C-SYNC-08 | A backup file restores the history on another phone, and only for its own account. | journey |
| C-SYNC-09 | Keep private keeps an expression from the editor. A private note never goes to the editor. | journey |
| C-SYNC-10 | Usage statistics carry no card, text or note, and with sharing off none are sent. | journey |

## Updates and offline

| ID | Promise | Proof |
| --- | --- | --- |
| C-UPDATES-01 | Once set up, Fluent opens, studies and browses with no network, whatever the learner has done. | journey |
| C-UPDATES-02 | Before setup is complete, a page in the phone’s language says a connection is needed. | journey |
| C-UPDATES-03 | A new release downloads only what changed and opens at the next launch, never under the learner’s finger. | journey |
| C-UPDATES-04 | A release cut off half way is tried again. It is never opened in part. | journey, rule |
| C-UPDATES-05 | A release that fails to start twice goes back to the last good one by itself. | journey |
| C-UPDATES-06 | An update keeps every rating, setting and private expression. | journey |
| C-UPDATES-07 | Every phone gets the new release: an app left open, one signed out by time, one opened while signed out. | journey |
| C-UPDATES-08 | A phone without room says so and takes the release once there is. | journey in Chrome: only Chrome lets a test set how much a site may store |
| C-UPDATES-09 | Recordings of Listen still play with no network after an update. | journey |
| C-UPDATES-10 | Check for updates tells the truth: offline, refused, waiting for a sign-in or up to date. | journey |
| C-UPDATES-11 | Production takes a commit only when every check of it passed on its latest attempt, in both browsers. | rule |

## Admin

| ID | Promise | Proof |
| --- | --- | --- |
| C-ADMIN-01 | Only an administrator signed in with Google, or with a passkey made for Admin, opens Admin. | journey |
| C-ADMIN-02 | Sign out hides everything at once and says when the server has not confirmed it. | journey |
| C-ADMIN-03 | The owner can pause and resume sign-ups, and Admin says who did it and when. | journey |
| C-ADMIN-04 | Blocking, changing a role and starting an account as new ask first. Cancel changes nothing. | journey |
| C-ADMIN-05 | Submissions show the shared words, never who sent them. | journey |
| C-ADMIN-06 | Invitations can be sent, given places and ended from a phone. | journey |
| C-ADMIN-07 | An earlier release can go live again, as a new generation. | journey |
| C-ADMIN-08 | Publish to production only asks. It says what is missing, and the owner approves on GitHub. | journey |
| C-ADMIN-09 | When a request gets no answer, Admin never says it is done, nor shows an older answer as the new one. | journey |
| C-ADMIN-10 | Health receives faults with their place in the code and never the learner’s words. | journey |
| C-ADMIN-11 | Every section fits a 320 pt phone. | journey |
| C-ADMIN-12 | A passkey made for Admin opens only Admin. It is made after Google and ends when it is removed or the role is lost. | journey |
