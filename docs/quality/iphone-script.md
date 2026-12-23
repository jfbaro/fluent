# Ten minutes on a real iPhone

What no browser test can prove: how it feels in the hand. Do it on staging, after `npm run verify:staging` and before
asking for production. Use the app on the Home Screen, not a Safari tab. Anything that looks or feels wrong stops the
release: say which step, and film the screen if you can.

| Minutes | Do | It is right when |
| --- | --- | --- |
| 1 | Open Fluent from the Home Screen. Close it from the app switcher and open it again. | The icon stays in place until the first card. No white or black flash. |
| 2 | Swipe ten cards, slowly and fast, in the four directions. Undo two of them. | The card stays under the finger. The next one is already there. Nothing blinks. There is a light tick at the point where letting go acts. |
| 3 | Tap cards to turn them, and drag starting on Play and on an answer button. | The turn is smooth. A drag never presses the button. |
| 4 | Play three expressions. Turn on Play automatically and go through three more. | The sound starts at once and stops when the card leaves. |
| 5 | Open Listen: it is silent. Tap Play, lock the phone and listen for a minute. Use Pause and Next on the lock screen. | It goes on with the screen locked and shows the expression. |
| 6 | Turn on Airplane Mode. Close the app, open it, answer five cards, open every tab. | Everything opens. Nothing asks for a connection. |
| 7 | Turn Airplane Mode off and wait a minute. Look at Settings, Account & data. | It says when the account was updated, and nothing is waiting. |
| 8 | Drag from the left edge on two screens inside Settings. | The screen follows the finger back, as in other iPhone apps. |
| 9 | Change the phone between light and dark with Fluent open. In dark, open Sign in with email and let the browser fill the address, in Safari and in Chrome. | Every screen changes with it. A filled address keeps the dark field and light text, with no pale box. |
| 10 | In Settings, About Fluent, check for updates. | It names the release staging serves. |

When the release changes signing in, take one minute more. On a phone that never used a passkey here, look at Sign in: it
says nothing about one. Sign in with Google or a code: the first card shows, then the question about Face ID. Turn it on,
sign out and sign in with it, from the Home Screen icon too. Then remove it in Settings, Account & data, Passkeys and sign
out again. It is right when the phone's own dialog opens only on a tap, the same account opens with nothing typed, and
the button is gone once the key is removed while Google and the email code still work
([0534](../decisions/0534-passkeys-for-learners.md), [0537](../decisions/0537-face-id-asked-once-after-signing-in.md)). In the admin, under Your passkeys, do the same once
more after Google ([0535](../decisions/0535-passkeys-for-the-admin.md)).

Say in the pull request or the release note that this was done, on which iPhone and which iOS. An Android phone follows
the same steps; its system back replaces step 8.
