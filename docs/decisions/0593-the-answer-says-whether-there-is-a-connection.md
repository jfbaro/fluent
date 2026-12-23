# 0593 The answer says whether there is a connection

**Accepted** on 23 December 2026. Amends [0188](0188-sign-in-recovery.md).

A browser can say it is offline when it is not. Safari's engine on Linux, the one our tests run, did so in 6 of 172 first
visits: `navigator.onLine` was false from the start of the page and corrected itself about 1.7 seconds later. On an
iPhone the same was [reported to WebKit](https://bugs.webkit.org/show_bug.cgi?id=227113), in a simulator, where it stayed
false after a change of Wi-Fi. We have not seen it on a real iPhone.

Sign in believed it. It answered "Connect to the internet to sign in" and sent nothing, so while the browser was wrong
nobody could get in. On a new phone the account's progress was not asked for either, and the learner started among new
cards.

**The rule.** When someone asks for something that needs the Worker to get in, Fluent asks the Worker. Only a request that
gets no answer says there is no connection:

- **Google and passkey** send their first request at once.
- **An email code.** If the browser says offline, Fluent asks the Worker how sign-in works here before it runs the human
  check, which without a connection would wait half a minute for its token.
- **The progress of a new phone** is asked for right after signing in, because the answer to signing in has just proved
  the connection.

Without a connection a request fails at once, so the message is as quick as before.

**What still believes the browser.** Work nobody asked for (automatic saving, statistics, the library, reminders) waits
until the browser says the connection is back. Asking anyway would spend battery and data on requests that fail, and the
browser corrects itself. Save now also waits: with no connection it must send nothing (R182). If a real phone ever keeps
saying offline, these are the next place to look.
