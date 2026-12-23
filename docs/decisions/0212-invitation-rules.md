# 0212 Count days for one member at a time

**Accepted.** This amends the fixed numbers and daily rows in [0157](0157-fluent-can-be-by-invitation.md).
Amended by [0571](0571-a-day-asks-d1-three-times.md): changed rules reach every copy of the Worker within a minute.
Start with three invitations at once and one more for 40 days in 60, up to three unspent. These are editable
defaults. Zero starting invitations is valid. Each new account gets the current grant. A change never
recalculates an earlier grant, lowers a balance or cancels a code. A pending invitation reserves one.
Cancellation and expiry release it. The cap includes reservations so a refund cannot create extra credit.

Keep up to 90 UTC days in a bitmap on the member's own row. The first signed-in contact each day moves
the window. Check that member alone with the rule in force that day. A grant starts a fresh window.
Two phones cannot earn twice for one day. No job walks the membership and no study or usage report is read.
The database forgets old bits on next use. Deleting the account deletes the record.

Keep migration 0011 and leave 0010 to its owner. Existing accounts start with three through a column
default. Admission, member controls and Admin build on the same contract in separate reviews. Apply the
migration before any Worker using it. Keep the current sign-up position until an administrator changes it.

Reuse the signed-in session read and combine the first visit with the member's last-seen write when due.
Separate lookups pushed a full progress request above its query budget. Keep the public relay mode name
`invite` for installed clients. Only `invitations` means a member code. Compare grant settings across both
sites like the daily cap (0077).

The eight new counters and their labels take Admin from 53.2 to 53.4 KB compressed. Allow 53.5 KB
to distinguish refusals, exhausted seats and actual joins without opening individual accounts.
