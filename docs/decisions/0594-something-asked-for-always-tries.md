# 0594 What the learner asks for always tries the server

**Accepted** on 23 December 2026. Goes on from [0593](0593-the-answer-says-whether-there-is-a-connection.md), which fixed Sign in.

0593 let Sign in ask the Worker when the browser says offline, because a browser can say so by mistake. The rest of the
app still took its word. On a phone whose browser kept saying offline, the answers stayed safe on the phone but nothing
reached the account: Save now said there was no connection, automatic saving waited, Sign out left without its last save,
Download library did not start and Check for updates did not look.

**One place knows.** `lib/platform/connection.ts` says whether there is a connection. It is online when the browser says
so, or when Fluent's server has answered a request sent while the browser said offline. That answer counts until a
request gets none or the browser reports a change, and then the browser's word counts again. An answer to a request sent
before the change proves nothing: it may be the last thing to arrive before the connection went.

**What the learner asks for always tries.** Signing in, Save now, the last save of Sign out, Download library and Check
for updates ask the server first when the browser says offline. With no connection that request fails at once, so the message is as quick as
before, and Save now still sends no progress (R182).

**A code by email has one path.** The first code and Resend code go through the same function, which asks for the
connection before the human check. Resend did not, so without a connection it could wait half a minute for the check and
then blame the request.

**What nobody asked for adds no request.** Automatic saving, the check of the sign-in and the expressions waiting to be
sent follow `connection`. Five seconds after it opens, Fluent already asks the site for a new release. That request is
answered only by the server, so it also tells Fluent that there is a connection, and what was waiting starts then. A
phone that really is offline sends nothing more than before, and one whose browser is wrong is put right at each opening.

**An answer is never lost or saved twice.** Being wrong about the connection only changes when a request leaves. An
answer stays on the phone until the account confirms it, and a batch sent again has the same ID, so the account
stores it once. A property test checks this with the browser wrong in either direction while requests are lost, answered
to nobody, doubled and refused ([0380](0380-property-tests.md), `progress-connection.test.ts`).

We left out trying again every few minutes: it would spend battery on requests that fail, to help a case that the next
opening already solves.

**Every part of the page asks that one place.** The first version left Listen, Study, statistics and problem reports with
the browser's word, as if being wrong there cost nothing. It did: Listen refused to look for a recording that was not on
the phone (R607), and Study kept to the cards already there. A test now refuses that question to the browser anywhere
else in the page. Only the service worker still goes by the browser's word, for what it downloads by itself.
