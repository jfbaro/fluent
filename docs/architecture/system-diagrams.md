# System diagrams

Checked against the Worker, migrations 0001 to 0015 and the phone on
18 December 2026. AS-IS describes the code on main. Release status is
separate. Dashed lines in TARGET show work still to build. See
[0156](../decisions/0156-architecture-diagrams-stay-current.md).

## AS-IS

```mermaid
flowchart LR
  Learner[Installed learner] --> Study[(Local study history and settings)]
  Learner --> SW[Service worker] --> Cache[(Verified releases and clips)]
  SW -->|Background updates and audio| Worker
  Learner -->|Account sync, invitations and usage| Worker
  Learner -->|After a complete save| Checkpoint[Format 2 checkpoint builder and reader]
  Checkpoint -->|Confirmed positions| Worker
  Worker -->|Verified account route and token fingerprint| Store
  Worker -->|Old cookie only| Legacy[D1 session lookup] -->|Recheck and import| Store
  Store -->|Check or revoke immediately| Sessions[Sessions and expiry alarm]
  Store -->|Account status, role and hourly visit| D1
  Worker -->|Private progress sync| Store[(SQLite Durable Object per learner)]
  Store -->|Verify checkpoint in one transaction| Fold[Replace covered batches older than 35 days]
  D1 -->|Copy then retain for 30 days| Store
  Cron[Reminder cron] -->|Migrate dormant accounts and purge removed stores| Worker
  Worker --> D1[(Accounts, codes, visits, usage, invitations, releases and audit in D1)]
  Worker --> Turnstile[Human check]
  Worker --> Push[Study reminder services]
  KoFi[Ko-fi] -->|Webhook| Worker
  Worker <-->|Publish through staging| Actions[GitHub Actions]
  D1 -->|Deleted account| Purge[Retry object deletion] --> Store
  Cron -->|After reminders from 06:00 UTC| Cleanup[Leased D1 cleanup]
  Cleanup -->|Save totals and return dates before deletion| Totals[(13 months of daily totals)]
  Cleanup -->|Remove attempts after three months| Attempts
  Cleanup --> Runs[(90 days of cleanup history)] --> Health
  Totals --> Groups
  D1 -->|In the same transaction| Groups[(Anonymous daily and account counts)]
  Cron -->|After reminders and cleanup| Snapshot[Publish totals and a digest]
  Groups --> Snapshot --> Engine[Workers Analytics Engine per site]
  Engine -->|SQL API| Check[Verify snapshot and apply changes]
  Groups -->|Newer counts or complete fallback| Check
  Check --> Overview[Overview]
  Check --> Usage
  Usage --> Returns[Coming back]
  D1 -->|Indexed stopped list and learner details| Usage
  Totals --> Health
  Learner -->|Public immutable files| Edge[Workers Cache per version] -->|Miss| Worker
  Worker -->|Audio only| Pass[Session-bound five-minute pass]
  Pass -->|Missing or invalid| Store
  Pass -->|Valid| Clips[Private clip cache]
  Store -->|Authorised recording| Clips
  Clips -->|Miss, no Cache API, HEAD or range| R2
  Worker --> R2[(Immutable objects)]
  Worker --> Google[Google sign-in]
  Worker --> Mail[Mail module]
  Mail --> Queue[(D1 encrypted mail and permits)]
  Minute[Minute recovery tick] --> Consumer[Leased consumer]
  Queue --> Consumer
  Consumer -->|Up to 100| Resend
  Mail -->|Free permit| Resend[Resend]
  Learner -->|Report an issue| Form[Public GitHub form]
  Learner -->|One retry key per tap| Pending[(Local queue)]
  Pending -->|Anonymous if sharing is off| Worker[Cloudflare Worker]
  Worker --> Attempts[(D1 issue_attempts)]
  Attempts -->|Latest 100 rows via admin API| Health[Admin Health]
  Admin[Online Admin] -->|Authorised requests| Worker
  Admin --> Sections[Sidebar or resizing phone tabs] --> Health
  Sections --> Invitations[Invitations] --> Sheet[Scrollable invitation sheet]
  Sections --> Usage[Usage] --> Bars[One bar per displayed name]
  Sections --> Lists[People and Releases] --> Rows[Details within narrow records]
  Health --> Rows
  Health --> Tables[Comparison tables scroll inside panels]
  Usage --> Tables
  Usage --> Chart[Daily chart with selected day below]
  Health -->|Latest run and delays over 48 hours| Status[Cleanup details]
```

An attempt says someone tapped the link. It cannot tell us whether GitHub received a report.
See [0150](../decisions/0150-issue-attempts.md) and [invitations](invitations.md).


## AS-IS sign-in and revocation

```mermaid
sequenceDiagram
  participant P as Phone
  participant W as Worker
  participant D as D1
  participant S as LearnerStore
  P->>W: Request an email code or continue with Google
  W->>D: Check admission, limits and proof of address
  W->>S: Issue a session for this account
  S->>D: Activate only an eligible account
  S->>S: Keep the token fingerprint and schedule expiry
  W-->>P: Signed account id and random token
  opt Older token-only cookie
    P->>W: Existing cookie
    W->>D: Look up account by live fingerprint
    W->>S: Recheck and adopt the legacy session
    W-->>P: Include the account route at hourly renewal
  end
  opt Block or sign out everywhere
    W->>S: Revoke all sessions for the account
    S->>D: Revoke legacy sessions and apply any block
    S-->>W: Confirm revocation
  end
```

Hourly activity and admin role checks still reach D1. The store serialises
sign-in and blocking. A failed block can require a fresh sign-in. A completed
block leaves no session alive. The learner keeps the offline copy.

## AS-IS progress and recovery

```mermaid
sequenceDiagram
  participant P as Phone and IndexedDB
  participant W as Worker
  participant S as LearnerStore
  participant D as D1
  Note over P: The first card never waits for a save
  P->>W: Sync cursor and new batches
  W->>S: Verified account route and token fingerprint
  S->>S: Check live session
  opt First move for this account
    S->>D: Freeze sequence and read pages in order
    S->>S: Verify each row and wait for durable storage
    S->>D: Start the 30-day rollback window
  end
  S->>S: Recheck session and save changes once
  alt Cursor below the checkpoint
    S-->>P: Checkpoint pages, then later batches
  else Current cursor
    S-->>P: New changes and cursor
  end
  opt Caught up and old batches available
    S-->>P: Confirmed source range and previous entries
    P->>P: Select retained positions
    P->>W: Same sync route with checkpoint
    W->>S: Check session and proposal
    S->>S: Commit the new head and covered deletes atomically
  end
```

An interrupted move resumes without exposing an empty or partial account.
A real cursor mismatch still allows recovery. A rollback keeps the store,
the newer saves and the session reader. See [scale](../operations/scale.md)
sections 9.7a, 12 and 15.

## AS-IS Admin totals

[0237](../decisions/0237-admin-analytics.md) keeps all account and phone identifiers in D1.
The digest identifies one complete snapshot. A missing part, an old response or sampling
takes the same fallback path. A corrected day replaces its previous contribution.

```mermaid
sequenceDiagram
  participant D as D1
  participant C as Ten-minute cron
  participant E as Analytics Engine
  participant W as Worker
  participant A as Admin
  C->>D: Capture anonymous groups and clear change flags atomically
  C->>E: Write numbered parts for this site
  C->>D: Save digest only if this capture is still current
  A->>W: Request Overview or Usage
  W->>W: Check session and administrator role
  W->>E: Read latest parts for this report
  W->>D: Read digest and changed groups together
  alt Complete and verified
    W->>W: Replace any groups changed since capture
  else Missing credentials, error, sampling or digest mismatch
    W->>D: Read the small aggregate groups
  end
  W-->>A: Exact totals, including sign-up weeks on Usage
  opt Larger list requested separately
    A->>W: Show learners
    W->>D: Read a page of up to 100 names
    W-->>A: Learner details
  end
```

## AS-IS email delivery (0240)

```mermaid
sequenceDiagram
  participant W as Worker
  participant M as Mail module
  participant Q as Encrypted D1 queue
  participant R as Resend
  W->>M: Accepted email request
  M->>Q: Write with code and try to reserve a permit
  alt Slot available and queue empty
    M->>R: Send immediately
  else Busy
    M-->>W: Expected wait in seconds
    Q->>M: Deliver up to 100 eligible requests
    M->>R: Send batch
  end
  R-->>M: Accepted
  M->>Q: Start ten minutes and clear ciphertext
```

## AS-IS High load mode (0241)

```mermaid
flowchart LR
  Admin[Overview] --> Mode[Off, On or Automatic]
  Mail[New address wait, email delivery only] --> Mode
  Mode --> SignIn[Google first and two minutes between codes]
  Mode --> Library[Pause marked Full library requests for one hour]
  Mode --> Refresh[Background refresh]
  Refresh --> Save[Ask for fifteen minutes after a complete save]
  Study[Study and Save now] --> Normal[Always served]
```

## AS-IS Owner alerts (0242)

```mermaid
flowchart LR
  Events[Sign-in and service events] -->|After response| State[(D1 incident state)]
  Checks[Outside release result] -->|Publisher token| State
  Cron[Ten-minute tick] --> Totals[UTC counters and mail wait]
  Totals --> State
  State --> Health[Admin Health]
  State -->|One claim per incident| Notify[Notify owner]
  Owner[Owner with Google] --> Devices[(Up to three devices)]
  Devices --> Notify
  Notify --> Push[Admin push worker]
  Push -->|Tap| Health
  Notify --> Telegram[Private Telegram chat]
  Watcher[Scheduled GitHub Actions] -->|Every fifteen minutes| Probe[Site and public health route]
  Watcher --> Telegram
```

## AS-IS New accounts (0243)

```mermaid
flowchart LR
  Code[Verified email code] --> Account{Has an account?}
  Google[Google] --> Account
  Google -->|Provider busy| Offer[Offer an email code]
  Account -->|Yes| Existing[Existing sign-in checks]
  Account -->|No| Admission{Room for another account?}
  Overview[Overview limit, off by default] --> Admission
  Admission -->|Yes| Insert[Create account and spend any invitation seat together]
  Admission -->|No| Wait[Keep code deadline and invitation, retry in one minute]
```

## AS-IS local load test (0244)

The [load test](../operations/load-test.md) has no route to a live site.
Its entry point and counters exist only in the local bundle.

```mermaid
flowchart LR
  Command[Load test] --> Setup[Temporary local Worker and synthetic accounts]
  Setup --> K6[k6 on loopback]
  Source[Browser tests or local Admin export] --> Profile[Only launch and rating counts]
  Profile --> K6
  Hour[PR 140 hour] --> K6
  K6 -->|Concurrent learner days| App[Fluent Worker in workerd]
  App -->|Updates, code relay and usage| D1[(Local D1)]
  App -->|Signed session and saves| Store[(SQLite Durable Object per learner)]
  Store -->|Visit and account status| D1
  App -->|Authorised clip| Cache[Local clip cache] -->|Miss| R2[(Test recordings in local R2)]
  App --> Meter[Binding counts and process CPU]
  K6 -->|Latency and errors| Report[Aggregate results]
  Meter --> Report
  Report --> Compare[Compare previous run and PR 140]
  Command -->|Also on error| End[Stop the Worker and remove the test directory]
```

## AS-IS account security checks (0245)

```mermaid
flowchart LR
  CI[Pull request and Full] --> Tests[Unit tests with synthetic accounts]
  Tests --> Router[Worker router in memory]
  Router --> Relay[Local code relay]
  Relay --> D1[(Temporary D1 schema)]
  Router --> D1
  Router --> Stores[(Separate local learner stores)]
  D1 --> Verify[Check responses and saved state]
  Stores --> Verify
```

## AS-IS staging security checks (0246 and 0247)

```mermaid
flowchart LR
  Full[Manual Full on main] --> Capture[Staging response check]
  Capture -->|No marker| Skip[Record skip in Full summary]
  Capture -->|Five labelled reads| WAF[Staging firewall]
  WAF --> Site[Staging Worker]
  Site --> Verify[Check roles and generation]
  Verify --> Archive[Response policy headers only]
  Archive --> ZAP[ZAP passive checks offline]
  Archive -->|API cache directives| Nuclei[Nuclei file checks offline]
  ZAP --> Reports[HTML per tool and role]
  Nuclei --> Reports
  Reports --> Gate[High or Critical stops Full]
  Verify -->|Incomplete| Stop[Fail Full]
```

The staging check sees the deployed generation. The local tests above
cover the candidate. The two never share credentials.

## TARGET

```mermaid
flowchart LR
  Worker[Worker] -.-> Reports[Optional report details]
  Rehearsal[Launch rehearsal] -.-> Staging[Live staging capacity and email delivery]
  classDef planned stroke-dasharray: 6 4
  class Reports,Staging planned
```

| Planned change | Source and status |
| --- | --- |
| More detailed issue reports | Proposed in section 11. Only the tap is recorded today under [0150](../decisions/0150-issue-attempts.md). |
| Launch rehearsal on staging | Section 14.7 of [Scale](../operations/scale.md). The local test measures the Worker and its stores. Live edge, provider and quota behaviour remain unverified. |

## Keeping the diagrams current

Update both views when a store, binding, service, queue, cron job or outside
party changes, or when a request reads or writes a different store. Move
completed pieces into AS-IS in the same pull request. Record any new direction
in TARGET with the decision that sets it. See [rule 58](../commandments.md#4-structure).
