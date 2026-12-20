# Invitations

## As-is

```mermaid
flowchart TD
  Link[Link or QR fragment] --> Strip[Remove fragment]
  Strip -->|Signed out| Code
  Paste[Type or paste message] --> Code
  Strip -->|Already signed in| Study[Study without spending a place]
  SignIn --> Summary[Mode and available invitations]
  Summary --> Cache[(Member database on this phone)]
  Cache --> List[Settings and Invitations]
  About[About Fluent or Invite] -->|On first open| Pages[One shared script]
  Pages --> List
  List -->|Show QR code| Generator[Separate offline QR generator]
  List --> Mode{Sign-up}
  Mode -->|By invitation and online| Reserve[Create a reservation]
  Mode -->|Open| Join[No code required]
  Mode -->|Paused| Wait[Keep dates and codes, disable sending]
  List -->|Cancel| CheckCode[Confirm selected code]
  CheckCode -->|Online only| End[Cancel this reservation]
  End --> Cache
  Reserve --> Cache
  List -->|Even offline| QR[Code or local QR]
  Admin[Phone Admin] --> Queue[Invitations list and seat holders]
  Queue --> Reserve
  Queue --> QR
  Queue -->|Full| Notice[Local notice once per group and capacity]
  Queue -->|Add one seat| Increase[Only the sender can raise the current total up to 50]
  Queue -->|Revoke confirmed| Block[Block account and end sessions]
  Admin --> Settings
  Admin --> People[Invitation links by member ID]
  Admin --> Usage[UTC counts without addresses or codes]
  Settings[Admin settings] --> Rules[(D1 signUp and invitationRules)]
  Session[Session check in LearnerStore] --> Day{First contact today?}
  Day -->|Yes| Member[(One user row with 90 bits and balance)]
  Rules --> Member
  Code[Invitation digits] --> MAC[Keyed lookup]
  MAC --> Check[Public status only]
  Check -->|Refused| Reason[Show the reason and offer another code]
  Check -->|Valid| Proof[Google or email challenge holds the invitation ID]
  Proof --> Existing{Existing account?}
  Existing -->|Yes| SignIn[Usual sign-in and block check]
  Existing -->|No| Tx[Single D1 transaction]
  Rules --> Tx
  Pace[Optional rolling minute account limit] --> Tx
  Tx -->|Active inviter, valid code and seat| Join[Insert user, record use and spend one place]
  Join --> SignIn
  Tx -->|Paused, paced or no place| Refuse[No account or use]
```

Migration 0011 puts the bitmap on the user row. A conditional day update prevents two phones claiming
the same day. First use reads the latest rule. No scheduled scan of members. An invitation reserves one
unspent place through a partial index until cancelled, used or expired. The balance falls only on use.
The use references the new account. Deletion removes that link without reopening the seat.

The invitation ID is a random UUID. Separate HMAC labels derive the digits and their indexed lookup key.
No raw code in D1, URLs sent to the Worker, audit events or statistics. A network hash limits each group
code to three new accounts per hour on that network. Cleanup drops old hashes and unused ended codes.
No progress or study history participates.
