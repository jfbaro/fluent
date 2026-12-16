# System diagrams: AS-IS and TARGET

Two pictures of the whole system, kept up to date by rule
([commandment 58](../commandments.md#4-structure), [decision 0156](../decisions/0156-architecture-diagrams-stay-current.md)):

- **AS-IS** is what runs on `main` today. It is a fact, checked against the code.
- **TARGET** is where the architecture is going, as far as decisions and proposals say today. Pieces with a
  **dashed border** are not built yet. Each one names the decision or section that describes it, and its status.

The owner's plan (16 December 2026): first the learner experience, then one program that moves the AS-IS straight to
the TARGET, with no step in between ([scale](../operations/scale.md) sections 13 to 15, backlog 9a to 9d).

GitHub draws these diagrams from the Mermaid text below. To check an edit, open the file's preview on GitHub, or paste
a block into [mermaid.live](https://mermaid.live).

## 1. AS-IS: what runs today

Checked against `main` on 16 December 2026 (`worker/wrangler.jsonc`, `worker/src/index.ts`, `worker/migrations/0001`
to `0009`).

```mermaid
flowchart LR
  subgraph Phone["Learner's phone: offline first"]
    App["Learner app<br/>Svelte 5 PWA"]
    SW["Service worker<br/>/sw.js"]
    IDB[("IndexedDB<br/>study data, outbox,<br/>usage, release pointers")]
    CS[("Cache Storage<br/>verified release files,<br/>clips")]
    App --- IDB
    App --- SW
    SW --- CS
  end

  AdminUI["Admin PWA at /admin<br/>online only, Google only"]

  subgraph CF["Cloudflare"]
    RL["Rate limiters<br/>per network, in memory"]
    W["Worker 'fluent'<br/>pages, sign-in, API,<br/>publishing, admin"]
    Cron["Cron every 10 min<br/>study reminders"]
    D1[("D1 fluent-core, shared by all<br/>accounts, sessions, sign-in codes,<br/>rate limits, app settings,<br/>usage days, progress batches,<br/>push addresses, submissions,<br/>publications, audit")]
    R2[("R2 fluent-objects<br/>immutable, named by digest:<br/>HTML, manifests, code,<br/>text shards, audio")]
    TS["Turnstile<br/>human check"]
  end

  Google["Google sign-in"]
  Resend["Resend<br/>code emails"]
  PushSvc["Push services<br/>Apple, Google, Mozilla"]
  GH["GitHub<br/>CI, promote workflow"]
  KoFi["Ko-fi"]

  App -->|"sign in, progress every 5 min,<br/>usage once a day"| RL
  SW -->|"updates, release files,<br/>clips: one D1 session read each"| RL
  AdminUI --> RL
  RL --> W
  W -->|"session read on every<br/>signed-in request"| D1
  W -->|"at most 2 reads a request"| R2
  W --> TS
  W --> Google
  W -->|"one email a request"| Resend
  Cron --> W
  W -->|"due reminders"| PushSvc
  W <-->|"Publish to production"| GH
  KoFi -->|"webhook"| W
```

What this shape means at scale ([scale](../operations/scale.md) section 13): one D1 database holds every learner's
progress history and every session, so it is the first wall (10 GB and about 1,000 queries a second for everyone);
each clip reads a session from D1; email goes out one request at a time, with nothing to pace or queue it; the only
alerts are the owner looking at Admin › Health.

## 2. TARGET: where it is going

```mermaid
flowchart LR
  subgraph Phone["Learner's phone: offline first, unchanged"]
    App["Learner app<br/>Svelte 5 PWA"]
    SW["Service worker<br/>/sw.js"]
    IDB[("IndexedDB<br/>study data, outbox,<br/>usage, release pointers")]
    CS[("Cache Storage<br/>verified release files,<br/>clips")]
    App --- IDB
    App --- SW
    SW --- CS
  end

  AdminUI["Admin PWA at /admin<br/>on the owner's Home Screen:<br/>alerts by push"]

  subgraph CF["Cloudflare"]
    Cache["Workers Cache<br/>immutable files, no Worker CPU"]
    W["Worker 'fluent'<br/>clip pass: signed cookie,<br/>no D1 read per clip"]
    LS[("Learner store, one per account<br/>SQLite Durable Object:<br/>progress batches + checkpoint,<br/>sign-in sessions,<br/>daily save count")]
    D1[("D1 fluent-core, shared<br/>accounts and status, sign-in codes,<br/>email pace slots, rate limits,<br/>app settings incl. High load mode,<br/>usage days 30 d, issue reports 90 d,<br/>daily totals 13 months, return dates,<br/>publications, audit, cleanup runs")]
    AE[("Analytics Engine<br/>daily usage totals")]
    R2[("R2 fluent-objects<br/>immutable, named by digest")]
    Mail["Mail module deliver()<br/>8 emails a second"]
    Q[["Queue of waiting emails<br/>one consumer, batches of 100"]]
    Cron["Cron every 10 min<br/>reminders, cleanup slices,<br/>High load checks, rate alerts"]
    Notify["notify()<br/>push + Telegram together"]
  end

  Google["Google sign-in"]
  Resend["Resend"]
  PushSvc["Push services"]
  Telegram["Telegram bot"]
  Watcher["GitHub Actions watcher<br/>every 15 min, from outside"]

  SW -->|"release files, clips"| Cache
  Cache -->|"miss"| W
  App -->|"sign in, progress,<br/>usage"| W
  AdminUI --> W
  W -->|"cookie carries the account:<br/>session + progress in one call"| LS
  W -->|"accounts, codes, settings,<br/>admin lists"| D1
  W -->|"usage uploads"| AE
  W --> R2
  W --> Google
  W -->|"every email"| Mail
  Mail -->|"free slot, empty queue:<br/>send at once"| Resend
  Mail -->|"busy: wait, never refused"| Q
  Q -->|"batch call"| Resend
  Mail -.->|"slots, codes start<br/>10 min when sent"| D1
  Cron --> W
  W -->|"reminders"| PushSvc
  W --> Notify
  Notify --> PushSvc
  Notify --> Telegram
  Watcher -->|"site down"| Telegram

  classDef planned stroke-dasharray: 6 4
  class Cache,LS,AE,Mail,Q,Notify,Telegram,Watcher planned
```

| Piece | What changes from AS-IS | Source | Status |
| --- | --- | --- | --- |
| Learner store (Durable Object) | Progress and sign-in sessions leave the shared D1; each account gets its own SQLite store; the checkpoint and the 35-day fold run inside it; blocking and sign out everywhere call it | [scale](../operations/scale.md) 9.7a and 15, backlog 9d; amends [0114](../decisions/0114-progress-is-kept-in-the-learners-account.md) | Recommended, owner's choice; decision card open |
| Analytics Engine | Daily usage totals counted as phones upload, so Admin › Usage no longer adds up D1 rows | [scale](../operations/scale.md) 15 (step B) | Proposed |
| Retention and cleanup | Usage days kept 30 days, issue reports 90 days; daily totals and return dates kept 13 months; cleanup slices in the existing cron, safe to repeat | [0140](../decisions/0140-data-kept-for-a-set-time-and-cleaned-every-night.md) | Accepted in part (times and repeat-safe cleanup decided) |
| Mail module and queue | One `deliver()` for every email: a steady 8 a second, a queue that never turns anyone away, codes valid 10 minutes from sending | [0154](../decisions/0154-a-spike-never-slows-a-normal-day.md), [scale](../operations/scale.md) 14.2 | Rule accepted; build proposed |
| High load mode | Off, On or Automatic in `app_settings`; calm notes for new people, existing learners first | [0154](../decisions/0154-a-spike-never-slows-a-normal-day.md), [scale](../operations/scale.md) 14.4 | Rule accepted; build proposed |
| Workers Cache and clip pass | Immutable files answered from the cache; a signed clip pass instead of a D1 session read per clip | [scale](../operations/scale.md) 14.5 | Proposed |
| Alerts | `notify()` sends to the owner's iPhone by Web Push and to Telegram; an outside watcher on GitHub Actions | [0155](../decisions/0155-alerts-reach-the-owner-off-email.md) | Accepted, not built |

## 3. TARGET: signing in with an email code

What a learner sees never depends on how busy email is, only on how long the wait is
([0154](../decisions/0154-a-spike-never-slows-a-normal-day.md)). Sign in with Google replaces steps 1 to 17 with
Google's own page and ends with the same steps 18 and 19.

```mermaid
sequenceDiagram
  autonumber
  actor L as Learner
  participant P as Phone
  participant W as Worker
  participant D as D1 (shared)
  participant M as Mail module
  participant Q as Queue
  participant R as Resend
  participant S as Learner store

  L->>P: types an email address
  P->>W: POST /api/v1/auth/request (human check)
  W->>D: network and address limits, sign-up open, daily cap
  W->>D: new code challenge (HMAC of the address)
  W->>M: deliver(email, key, kind "code")
  alt a free 125 ms slot and nothing waiting
    M->>D: take the slot
    M->>R: send now
    W-->>P: Code sent, valid 10 minutes
  else email is busy
    M->>Q: add, encrypted
    W-->>P: calm note: arrives in about N minutes
    Q->>M: one consumer takes up to 100
    M->>D: still wanted? the 10 minutes start now
    M->>R: one batch call
  else an owner's limit (daily cap, red button, Resend month)
    W-->>P: calm note: try at HH:MM, or use Google
  end
  L->>P: types the code
  P->>W: POST /api/v1/auth/verify
  W->>D: check the code (5 tries, the last two codes work), account
  W->>S: open a session
  W-->>P: cookie with the account id and a random token
```

## 4. TARGET: saving progress to the account

The phone's side and the format do not change ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md),
[0115](../decisions/0115-one-rule-for-progress-conflicts.md)). The shared D1 is not on this path.

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone (outbox in IndexedDB)
  participant W as Worker
  participant S as Learner store

  Note over P: studying never waits for this. A save is due every 5 min (15 in High load mode), or on Save now
  P->>W: POST /api/v1/progress/sync (cookie, cursor, batches)
  W->>S: go to the account named in the cookie
  S->>S: check the session
  alt session unknown, ended or revoked
    S-->>P: 401: signed out, study goes on, nothing is deleted
  else the batch at the cursor is missing (new store, restore, rollback)
    S-->>P: reset: send everything again
  else normal
    S->>S: store new batches once (batch ids), count the day's saves
    S->>S: fold batches older than 35 days into the checkpoint
    S-->>P: new cursor and other phones' batches
  end
```

## Keeping these diagrams current

- A pull request that changes the architecture updates this file in the same pull request: a new or removed store,
  binding, service, queue, cron job or outside party, or a change in which store a request reads or writes.
- A pull request that builds a TARGET piece moves it into the AS-IS diagram, removes its dashed border from the
  TARGET, and updates its row in the table.
- A decision that changes the direction changes the TARGET in the same pull request as its record.
- The AS-IS line "Checked against `main` on" gets the date of the last check.
