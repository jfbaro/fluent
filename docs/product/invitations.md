# Invitations

See [the phone drawings](../design/proposals/invitations/README.md), [0157](../decisions/0157-fluent-can-be-by-invitation.md)
and [0212](../decisions/0212-invitation-rules.md). The controls and defaults below replace the numbers in the drawings.

| Who can join | New account | Existing active account | Waiting code |
| --- | --- | --- | --- |
| Open | Anyone | Signs in | Works and records the invitation |
| By invitation | Needs a valid code | Signs in | Works |
| Paused | Nobody | Signs in | Keeps its expiry date and works again when reopened |

A new account also needs room under the optional per-minute limit (0243).
When the limit is reached the person can try again after a minute with a still-valid code.
The limit leaves existing sign-ins and unspent places alone.

Changing the switch never spends an invitation. Admin can still add someone directly. The daily cap on codes
for new addresses still applies. In relay installations only pre-existing addresses receive a relayed code.

## Joining

Open an invitation link, scan the QR code or enter twelve digits. A pasted message may include spaces or dashes.
Tell the person who can see their address before they use Google or email. An existing member never takes a seat.
An invalid, expired, used, full or cancelled invitation offers another try and ordinary sign-in. An email request
never says whether an address exists. After joining in Safari, the person can sign in from the Home Screen.

## Inviting

In invitation mode, Settings offers Invite in place of Share Fluent. All done makes the same change only when
an invitation is available. Offer it just once under the usual sharing rule. Mention a new grant quietly once
on the day it arrives. No countdown.

The defaults are three invitations at the start, one more for 40 days of use in 60,
and a cap of three unspent invitations including reservations. Admin can set the starting number to zero. Each personal invitation reserves one place for
30 days. Show its dates, share again, read the code aloud, show a QR code or cancel. The last list and waiting
codes work offline. Creating, joining and cancelling need a connection. When someone joins, show the full email
and date to the inviter. A closed account leaves a used place with no address. Blocking an inviter suspends
their waiting codes. Deleting them ends those codes and removes the link to the accounts they invited.

## Admin

Invitations opens first on a phone in every mode. Overview stays first on a larger screen. Admin can choose the
starting number, days of use, window up to 90 UTC days, award and cap. Changes apply to future grants alone.
The first signed-in visit each day counts even if usage sharing is off. An award restarts the count.

Admin can make unlimited personal codes or one code for 2 to 50 seats, valid for up to 30 days. Start with
ten seats for seven days. Allow a private note and a choice of message language. Open WhatsApp or the sender's
mail app, copy the link or show the digits or QR code. Fluent sends no invitation email. End a code to stop more
joins. Only the sender can add one seat at a time, up to 50, without extending the expiry date.
When a code fills, Invitations shows a notice once per browser at that capacity. Revoking a seat blocks that account and ends its sessions. The seat stays taken. Show who invited whom
under People. Keep counts free of addresses and codes.

For storage and sign-in see [the architecture](../architecture/invitations.md).
