# System diagrams

Checked against the Worker, migrations 0001 to 0022 and the phone on
23 December 2026. AS-IS describes the code on main. Release status is
separate. Dashed lines in TARGET show work still to build. See
[0156](../decisions/0156-architecture-diagrams-stay-current.md).

## AS-IS

An installed phone reads its own copy first. One Worker per site serves one address,
the site's own domain ([0500](../decisions/0500-each-site-has-one-address.md)).

```mermaid
flowchart TB
  Phone[Installed learner] --> Local[(Study, settings and pending changes)]
  Phone --> SW[Learner service worker] --> Files[(Verified releases and recordings)]
  SW -->|Updates and media| Site[Site entry]
  Phone -->|After local launch| Site
  Admin[Online Admin] --> Site
  Site -->|Eligible public files| Edge[Workers Cache]
  Edge -->|Miss| Worker
  Worker -->|Learner page by language and address| PageEdge[Workers Cache, purged on publish]
  PageEdge -->|Miss| Worker
  Site -->|Pages, APIs and recordings| Worker[One Cloudflare Worker]
  Worker -->|Admin and service workers| Assets[Static Assets]
  Worker -->|HTML and immutable objects| R2[(Private R2)]
  Worker -->|Accounts, membership, Admin totals and publication| D1[(Site D1)]
  Worker -->|Sessions, private progress and daily statistics| Store[(SQLite object per account)]
  Store -->|Role, visits and legacy migration| D1
  Store -->|What a day's statistics change, numbered| Tally[(One tally object)]
  Tally -->|Hundreds of changes in one transaction| D1
  Worker -->|Anonymous report groups| AE[Analytics Engine]
  Worker -->|Optional checks| Auth[Google and Turnstile]
  Worker --> Mail[Resend]
  Worker --> Notify[Web Push and Telegram]
  Ko[Ko-fi webhook] --> Worker
  Worker <-->|Staging promotion| CI[GitHub Actions]
```

The [route table](worker-routes.md) names each caller. The [storage map](README.md#storage)
shows which data can reach each store. Admin uses account and aggregate data.
There is no Admin route into the learner's private progress. For one person's
statistics Admin asks that person's store, which answers with daily counts only.

### First visit on Android ([0292](../decisions/0292-android-welcome-install.md))

```mermaid
flowchart LR
  Welcome -->|Get started| SignIn[Sign in]
  Welcome -->|Add to Home Screen if due| Available{Browser prompt available?}
  Available -->|Yes| Prompt[Native install prompt]
  Available -->|No| Steps[Samsung Internet, Firefox or general menu steps]
  Steps -->|Late offer and a new tap on Install| Prompt
  Prompt -->|Cannot open| Steps
```

### Installed launch and release delivery

```mermaid
flowchart TD
  Open[Installed navigation] --> Ready{Verified candidate ready?}
  Ready -->|Yes| Commit[Promote and retain last healthy snapshot]
  Ready -->|No| Active
  Commit --> Active{More than two unconfirmed boots?}
  Active -->|Yes, previous available| Back[Quarantine failed snapshot]
  Back --> Page[Serve committed HTML and pin client]
  Active -->|Otherwise| Page
  Page --> Local[Local account and catalog]
  Local --> Card[Show Study before background requests]
  Card -->|Open another section| Section[Load its verified scripts from the same release]
  Card --> Ack[Confirm healthy boot]
  Ack --> Check[Check public HTML in background]
  Check -->|New snapshot| Verify[Verify manifest, index and required files]
  Verify -->|Interrupted| Keep[Keep working release and retry later]
  Verify -->|Complete| Next[Ready for next navigation]
  Ack --> Sweep[Keep active, previous, candidate and live pins]
```

With no local page the worker tries the network, then shows a translated offline
page on failure. First setup after sign-in commits the first verified copy as
healthy. See [the release contract](cache-offline-release-spec.md). The server
has one current publication per site. A local candidate is a downloaded update.

### Recordings and public files

```mermaid
flowchart TD
  Public[Public immutable file] --> Cache[Workers Cache]
  Cache -->|Miss on learner file| R2[(Private R2)]
  Cache -->|Miss on Admin asset| Assets[Static Assets]
  Library[Download library] --> Room{Room for missing files and margin?}
  Room -->|No| Free[Ask to free space]
  Room -->|Yes or unknown| Group[One group of 4 to 64 missing files]
  Group --> Clip
  Clip[Network recording request] --> Pass{Valid pass and matching session cookie?}
  Pass -->|No| Session[Check live session in LearnerStore]
  Session -->|Refused| Stop[No recording]
  Session -->|Allowed| Load
  Pass -->|Yes| Load{Marked library request under high load?}
  Load -->|Yes| Pause[503 with one hour to retry]
  Load -->|No| Whole{Unconditional whole GET with Cache API?}
  Whole -->|Yes| Internal[Check fluent-audio-v1 without cookies]
  Internal -->|Miss| R2
  Whole -->|No| R2
  Internal -->|Hit| Private[Private recording response]
  R2 -->|Authorised recording| Private
  Private -->|Service worker fetch| Digest[Verify then save one copy in Cache Storage]
```

A successful session check on a recording, `/me` or sync can grant a five-minute
pass. A pass cannot renew itself. Revocation stops account access immediately.
A previously issued pass can still fetch recordings until it expires. Local
playback needs neither the pass nor a session ([0239](../decisions/0239-clip-pass.md)).
A library pack follows the same path; the service worker splits it, verifies and saves each recording on its own,
and keeps no copy of the pack ([0351](../decisions/0351-library-packs.md)).

### Scheduled work and reporting

```mermaid
flowchart TB
  Minute[Every minute] --> Drain[Rescue pending mail in D1]
  Drain --> Remind[Move each due reminder a day on, then send it]
  Tick[Every ten minutes] --> Stores[Retry removed stores and migrate old accounts]
  Stores --> Hash[Clear expired invitation network hashes]
  Hash --> Clean[Lease daily cleanup from 06:00 UTC]
  Clean -->|Expire after 13 months| Groups[(D1 totals, one group a day)]
  Clean --> Runs[(Cleanup runs for 90 days)]
  Clean --> Publish[Publish anonymous Admin groups]
  Publish --> Check[Check owner alerts]
  Runs --> Health[Admin Health]
  Groups --> Health
  Alarm[Per-account alarm] --> End[Expire old sessions and reports in LearnerStore]
  Alarm -->|What the tally has not confirmed| Adds[UsageTally]
  Adds -->|After ten minutes, 500 changes or Usage or Health opened| Groups
  Phone[Report an issue] --> Form[Private editor]
  Form -->|Send report with account, optional screenshot and device| Messages[(D1 issue_reports, issue_report_pictures)]
  Messages -->|50 a page along the time index| Health
  Clean -->|Expire after 13 months| Messages
  Phone --> Tap[Local retry key per tap]
  Tap -->|Anonymous if sharing is off| Attempts[(D1 issue_attempts)]
  Attempts -->|Latest 100| Health
  Clean -->|Expire after three calendar months| Attempts
  Fault[First of each fault a day] -->|Cleaned on the phone| Reports[(D1 fault_reports)]
  Reports -->|Newest 20 of a fault| Health
  Maps[(R2 maps/, private source maps)] -->|One script's map, decoded in Admin| Health
  Reports -->|One person's last 7 days| People[Admin People]
  Clean -->|Expire after 7 days| Reports
  Button[Clean up now in Health] --> Clean
```

The maintenance order is in [maintenance.ts](../../worker/src/operations/maintenance.ts).
The minute's run sends every reminder that is due, each at most once ([0572](../decisions/0572-reminders-every-minute.md)).
Snapshots and alerts also run outside the daily cleanup window. Health warns
after 48 hours without completion. An [issue attempt](../decisions/0150-issue-attempts.md)
measures opening the form. The [private message](../decisions/0462-private-issue-reports.md) requires a separate tap on Send report and is kept in its own table, read in pages ([0491](../decisions/0491-issue-reports-in-pages.md)).
A [fault report](../decisions/0481-fault-reports.md) keeps a fault's stack places, cleaned message and last actions.

### Release checks and publication

```mermaid
flowchart TD
  PR[Pull request] --> Quick[Quick checks, security and both smoke runs]
  Quick -->|Green| Main[Main]
  Main --> Light[Light between batches]
  Main --> Full[Manual Full on the release commit]
  Full --> Parts[Four parts per browser and all listed upgrade bases]
  Parts --> Promises[Every promise of the contract passed in both browsers, 0514]
  Promises --> Gate
  Full --> Jobs[Quality, security and licences]
  Jobs --> Frames[Chromium and WebKit frame reports by interaction]
  Full --> Install[Count usage and first sync in installation costs]
  Install --> Save[Measure Study and Save now separately]
  Save --> Gate
  Parts --> Updates[Local learner updates leave the running Worker in place, 0299]
  Updates --> Gate[One successful first attempt and matching commit]
  Jobs --> Gate
  Gate --> Stage[Check parity and deploy to staging]
  Stage --> Verify[Outside check with fixed test learner]
  Verify --> Match[Match checkout, generation and manifest]
  Match --> Pass[Record staging commit and release]
  Pass --> Security[Verify staging: headers and both accounts on that generation, 0513]
  Security --> Owner[Owner starts promotion or checked deploy]
  Owner --> Recheck[Recheck Full, parity, live base, staged release and each staging security step]
  Recheck --> Copy[Copy missing staged objects and commit publication]
  Copy --> Outside[Signed-out outside check and staging record]
```

Light cannot authorise a release. Full itself publishes nothing and
needs no site. Verify staging checks the generation staging already serves. A release
check result can raise an alert but cannot create a staging pass. See the
[release gates](../operations/deploy.md#routine-release).

### Sign-in and revocation

```mermaid
sequenceDiagram
  participant P as Phone
  participant W as Worker
  participant D as D1
  participant S as LearnerStore
  alt Email
    P->>W: Request code with optional invitation
    W->>D: Apply limits and reserve challenge
    Note over P: Focus the code without scrolling the screen stack. Reserve room only for enabled actions (0304, 0307)
    P->>W: Submit six digits
    W->>D: Spend attempts and verify a live code
  else Google
    P->>W: Begin with optional invitation
    W->>D: Save handoff fingerprint and state
    W->>D: Record verified callback outcome
    P->>W: Collect with original handoff secret
  else Passkey, one set for the learner app and one for Admin (0534, 0535)
    P->>W: Ask for a question, on a tap
    W->>D: Keep its fingerprint for five minutes
    P->>W: The question signed by a key of this site
    W->>D: Spend the question, check the key, for Admin the role, and move its use count
  end
  Note over W,D: New account creation checks mode, pace and any seat together
  W->>S: Issue a session for this account
  S->>D: Activate only an eligible account
  S->>S: Keep the token fingerprint and schedule expiry
  W->>S: Check for saved progress, including legacy D1 rows, and on staging a request to start as new
  W-->>P: Session cookie, account, invitation summary, restore hint and any such request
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
  opt Remove a passkey, after a sign-in from the last ten minutes
    W->>S: Remove this key of this account
    S->>D: Delete the public key
    S->>S: End the other sessions it opened
  end
  opt An administrator becomes a learner (0535)
    W->>S: Change the role
    S->>S: End the sessions an Admin passkey opened
    S->>D: Set the role and delete the Admin passkeys together
  end
```

Hourly activity and admin role checks still reach D1. The store serialises
sign-in and blocking. A failed block can require a fresh sign-in. A completed
block leaves no session alive. The learner keeps the offline copy.

### Progress and recovery

```mermaid
sequenceDiagram
  participant P as Phone and IndexedDB
  participant W as Worker
  participant S as LearnerStore
  participant D as D1
  Note over P: Installed study starts locally. A new phone can restore before study.
  P->>W: Sync cursor and new batches
  W->>S: Verified account route and token fingerprint
  S->>S: Check live session
  opt First move for this account
    S->>D: Freeze sequence and read pages in order
    S->>S: Verify each row and wait for durable storage
    S->>D: Start the 30-day rollback window
  end
  S->>S: Recheck session and the batch under the cursor, saved or folded
  opt Staging, a request to start as new that this phone has not applied (0402)
    S-->>P: Erased: nothing is kept
    P->>P: Forget the account once and open on the welcome
  end
  opt Another batch, another saving time or none (a restore lost batches)
    S-->>P: Reset: the phone sends everything again
  end
  S->>S: Commit accepted batches once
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

The phone sends batches only under its saving choice. A fully caught-up phone
can propose positions for batches older than 35 days. A verified checkpoint
retains the necessary history. An interrupted move resumes without exposing an empty or partial account.
A real cursor mismatch still allows recovery: a cursor names its batch and when the store saved it, so a batch sent
again after a restore is not taken for the one the phone read ([0574](../decisions/0574-a-cursor-names-when-its-batch-was-saved.md)).
The store keeps both for every folded batch, so a phone behind the checkpoint is checked too ([0381](../decisions/0381-cursor-behind-the-checkpoint.md)).
On staging an administrator can make an account start as new: the store and the legacy D1 rows are erased, and until a
phone sends the id of that request the store keeps nothing it sends ([0402](../decisions/0402-start-as-new.md)). A rollback keeps the store,
the newer saves and the session reader. See [scale](../operations/scale.md)
sections 9.7a, 12 and 15.

### Daily statistics (0570)

```mermaid
sequenceDiagram
  participant P as Phone
  participant W as Worker
  participant S as LearnerStore
  participant T as UsageTally
  participant D as D1
  P->>W: The day's counts, about once a day
  W->>S: Checked against the session, with the owner's fault switch
  opt First report since 0570
    S->>D: Close this account's reports to the older Worker, then read them in pages
    S->>S: Keep them. D1 has already counted them
  end
  S->>S: Keep the highest revision and what it changes, in one transaction
  S->>T: Every change not confirmed yet, by number
  alt Answered
    T->>T: Skip the numbers it has, keep the others
    T-->>S: Confirmed
  else Away or its answer lost
    Note over S: The alarm offers them again within the hour
  end
  S-->>P: Accepted, whatever the tally said
  T->>D: One slice, only if the last one ended where it starts
  opt No answer, or not the right place
    T->>D: Ask how far D1 is and go on from there
  end
```

A person's own line in Admin › Usage and People, and the export, come from that person's
store, for one page of people at a time.

### Admin totals

[0237](../decisions/0237-admin-analytics.md) keeps every account and phone identifier out of Analytics Engine.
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
  W->>D: On Usage and Health, have the tally bring what waits first
  W->>E: Read latest parts for this report
  W->>D: Read digest and changed groups together
  alt Complete and verified
    W->>W: Replace any groups changed since capture
  else Missing credentials, error, sampling or digest mismatch
    W->>D: Read the small aggregate groups
  end
  W-->>A: Exact totals, including sign-up weeks on Usage
  opt Larger list requested separately
    A->>W: Show learners, People, Submissions or the audit log
    W->>D: Read one page along an index from the last row's cursor (0401)
    W-->>A: The page and the next cursor
  end
```

### Email delivery (0240, 0262)

```mermaid
sequenceDiagram
  participant W as Worker
  participant M as Mail module
  participant Q as Encrypted D1 queue
  participant R as Resend
  W->>M: Accepted email request
  M->>Q: Save challenge and encrypted mail together, try permit
  alt Slot available and nobody due before
    M->>R: Send immediately
  else Busy
    M-->>W: Expected wait in seconds
    M->>Q: Lease up to 100 wanted messages and a permit
    M->>R: Send batch
  end
  alt Accepted
    R-->>M: Accepted
    M-->>W: Sent, answer the phone
    M->>Q: Start ten minutes and clear ciphertext
  else Temporary failure or quota
    M->>Q: Back off or delay for quota
    Note over M,Q: The same messages go again together under the same key (R273)
    Note over M,Q: Retire failed envelopes after one hour
  end
```

Production has seven permits and staging has one. A permit remains held for a
second after the response. Background work and the minute tick share the same
queue. Relay codes skip Resend and start immediately.

### High load mode (0241)

```mermaid
flowchart LR
  Admin[Overview] --> Mode[Off, On or Automatic]
  Mail[New address wait over a minute] -->|Automatic| Mode
  Mode --> SignIn[Google first and two minutes between codes]
  Mode --> Library[Pause marked Full library requests for one hour]
  Mode --> Refresh[Background refresh]
  Refresh --> Save[Ask for fifteen minutes after a complete save]
  Study[Study, Save now and unfinished transfers] --> Normal[No extra delay from this mode]
```

Automatic returns to normal after 15 minutes below 15 seconds. Older clients
without the bulk marker keep access. The server asks clients to space automatic
saves only after a complete round ([0241](../decisions/0241-high-load.md)).

### Owner alerts (0242)

```mermaid
flowchart LR
  Events[Sign-in and service events] -->|After response| State[(D1 incident state)]
  Checks[Outside release result] -->|Publisher token| State
  Cron[Ten-minute tick] --> Totals[UTC counters and mail wait]
  Totals --> State
  State --> Health[Admin Health]
  State -->|One claim per incident| Notify[Notify owner]
  Owner[Owner with Google or the Admin passkey] --> Devices[(Up to three devices)]
  Devices --> Notify
  Notify --> Push[Admin push worker]
  Push -->|Tap| Health
  Notify --> Telegram[Private Telegram chat]
  Watcher[Scheduled GitHub Actions] -->|Every fifteen minutes| Probe[Site and public health route]
  Watcher --> Telegram
```

### New accounts (0243)

```mermaid
flowchart LR
  Code[Verified email code] --> Account{Has an account?}
  Google[Google] --> Account
  Google -->|Provider busy| Offer[Offer an email code]
  Account -->|Yes| Existing[Existing sign-in checks]
  Account -->|No| Mode{Mode and invitation allow entry?}
  Mode -->|No| Refuse[No account or seat spent]
  Mode -->|Yes| Admission{Room for another account?}
  Overview[Overview limit, off by default] --> Admission
  Admission -->|Yes| Insert[Create account and spend any invitation seat together]
  Admission -->|No| Wait[Retry in one minute without spending a seat]
```

### Local load test (0244)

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
  App -->|Updates and code relay| D1[(Local D1)]
  App -->|Signed session, saves and usage| Store[(SQLite Durable Object per learner)]
  Store -->|Visit and account status| D1
  Store -->|Changes to totals| Tally[(Tally object)] --> D1
  App -->|Authorised clip| Cache[Local clip cache] -->|Miss| R2[(Test recordings in local R2)]
  App --> Meter[Binding counts and process CPU]
  K6 -->|Latency and errors| Report[Aggregate results]
  Meter --> Report
  Report --> Compare[Compare previous run and PR 140]
  Command -->|Also on error| End[Stop the Worker and remove the test directory]
```

### Crowd test (0263)

The [crowd test](../operations/load-test.md#check-many-learners-at-once) has
no route to a live site. Its learner store wrapper and preparation routes
exist only in the test bundle.

```mermaid
flowchart LR
  Command[Crowd test] --> Phones[Phones running the app's progress code]
  Phones -->|Saves, usage and sign-in| App[Fluent Worker in workerd]
  App --> Store[(SQLite Durable Object per learner)]
  Store --> Tally[(Tally object)] --> D1[(Local D1)]
  App --> D1
  App -->|Codes| Resend[Stand-in Resend on the machine]
  Resend -->|Code| Phones
  Chaos[Jobs every 5 s and every minute, store, tally and Worker restarts] --> App
  Phones --> Expect[What each learner did]
  Store --> Check[Every phone, a fresh phone and every store compared]
  D1 --> Check
  Expect --> Check
  Check --> Report[Must be zero report]
  Command -->|Also on interruption| End[Stop the Worker and remove the test directory]
```

### Account security checks (0245)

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

### Staging security checks (0246, 0247, 0432, 0488, 0489 and 0513)

```mermaid
flowchart LR
  Mac[Verify staging or weekly command on clean main] --> Profiles[Two private Chrome profiles]
  Profiles -->|Five marked reads| WAF
  Setup[Set up one hosted account] --> Google[Fresh Google sign-in on staging]
  Google --> Account[Verify address, access and renewal]
  Account -->|One role only| Protected[Protected environment on main]
  Protected --> Capture[Dedicated hosted sessions]
  Direct[Verify staging started from Actions] --> Capture
  Direct --> Public
  Mac --> Public
  Weekly[Monday review on main] --> Capture
  Weekly --> Public[Public release and policies]
  Weekly --> Local[Repository and isolated account checks]
  Capture -->|No marker| Stop[Incomplete review]
  Capture -->|Five labelled reads| WAF[Staging firewall]
  WAF --> Site[Staging Worker]
  Site --> Verify[Check roles and generation]
  Verify -->|Hosted| Archive[Response policy headers only]
  Verify -->|Mac| Filter[Check addresses and filter headers locally]
  Filter --> Sample[Protected environment sample and digest in dispatch]
  Sample --> Bind[Check digest, age, commit, workflow and live manifest]
  Bind --> Archive
  Bind -->|Incomplete| Stop
  Archive --> ZAP[ZAP passive checks offline]
  Archive -->|API cache directives| Nuclei[Nuclei file checks offline]
  ZAP --> Reports[HTML per tool and role]
  Nuclei --> Reports
  Reports --> Gate[Require complete evidence and no High or Critical]
  Public --> Summary[Summary and generation match]
  Local --> Summary
  Gate --> Summary
  Verify -->|Incomplete| Stop
  Stop --> Alert[Actions failure and optional Telegram]
  Summary -->|Failure| Alert
```

The staging check sees the deployed generation. The local tests above
cover the candidate. The two never share credentials.

## TARGET

Only unbuilt changes appear below. The account stores, checkpoints, retention,
Admin totals, edge caches, D1 mail queue, High load mode, owner alerts, account
pace and local checks in 0233 to 0247 are in AS-IS. Credentials and live
measurements remain operational work. The phone already groups library
downloads (0303). Common retry rules across services are still planned.

```mermaid
flowchart LR
  Phone[Phone] -.-> Retry[Common retry and pause rules]
  Retry -.-> Worker[Worker]
  Worker -.-> Reports[Optional report details]
  Reports -.-> Admin[Admin Health]
  Worker -.-> Rollout[Stable and candidate channels]
  Rollout -.-> Installs[Selected installations]
  Rehearsal[Launch rehearsal] -.-> Staging[Live staging capacity and email delivery]
  classDef planned stroke-dasharray: 6 4
  class Retry,Reports,Rollout,Staging planned
```

| Planned change | Source and status |
| --- | --- |
| Staged rollout | [0018](../decisions/0018-staged-rollout.md) defers a second channel until weekly active installs pass 1,000. Separate from deployment to staging. |
| Shared retry policy | [Scale, section 10](../operations/scale.md#103-recommended-rules) proposes a common pause after repeated failures. Each uploader has its own policy today. |
| More detailed issue reports | [Scale, section 11](../operations/scale.md#111-report-an-issue) proposed an action history. Only the tap (0150) and an explicit message (0462) are recorded here. |
| Launch rehearsal on staging | Section 14.7 of [Scale](../operations/scale.md). The local test measures the Worker and its stores. Live edge, provider and quota behaviour remain unverified. |
| Retire a recording already on phones | [0280](../decisions/0280-retire-a-recording-on-phones.md), Proposed: retirements listed in Git, carried in the audio index, removed sooner by the phone's cleanup. Nothing is built. |

## Keeping the diagrams current

Update both views when a store, binding, service, queue, cron job or outside
party changes, or when a request reads or writes a different store. Move
completed pieces into AS-IS in the same pull request. Record any new direction
in TARGET with the decision that sets it. See [rule 19](../commandments.md#4-structure).
