# 0462 Send a private issue report inside Fluent

Accepted on 21 December 2026. Replaces the GitHub form in [0044](0044-share-fluent.md)
and amends [0150](0150-issue-attempts.md). Sharing Fluent and opening the
source code still work as before.

The owner wants someone with a problem to describe it without a public
post or another account. Open a Settings editor with one field, a clear
recipient and Send report. Like Add expression, it has no tab bar while
editing and asks before discarding a draft. Keep the draft in memory on
failure or while offline. Nothing submits it in the background. A
confirmed receipt replaces the form. Closing the app loses an unsent draft.

Keep the original tap separate, even if the writer cancels. With usage
sharing on, immediately request an upload of the pending counts. Preserve
the existing diagnostics switch, safe code locations and up to five recent
fault groups. With sharing off, the tap is still a random key without a
cookie or referrer. Never attach the anonymous key to a message.

Only Send report posts text. It tells the writer that Fluent administrators
see the message and account email. The Worker checks the session and the
account the editor opened with. It accepts up to 1,600 characters, measured
like the field in UTF-16 units. No account data, progress or diagnostics
are copied into the text. Limit new reports to five per account in 24 hours.
If the reply is lost, the same key, account and message get the same receipt.
An edited message gets a fresh key. Keep messages out of counters and logs.

Use the existing D1 issue_attempts table, cleanup and account cascade.
An automatic tap has a UUID. A message has a separate key beginning with
`report:` and a JSON object holding just the message. A new message costs
one rate limit update and one indexed row. The other end of the existing
link to users supplies the account email. Both kinds expire after three
calendar months (0236). No migration or new service is needed.

Use the time index for messages, identified taps and anonymous days. Only
anonymous taps need grouping. Read up to 100 rows from each list and merge
the two tap lists in the Worker. Using the key prefix to find messages and
then sorting the whole period cost Health 13 D1 reads in the empty inbox
test, above its limit of 10 (0203). The index lets each list stop early.

Health shows private, plain text messages apart from attempts. Keep the
latest 100 of each in the chosen period so that a burst of taps cannot
hide submitted reports. Show UTC times. The old app can keep sending
attempts and an old Admin can ignore the extra collection.
