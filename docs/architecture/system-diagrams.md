# System diagrams

## AS-IS

```mermaid
flowchart LR
  Learner[Installed learner] --> Study[(Local study history and settings)]
  Learner --> SW[Service worker] --> Cache[(Verified releases and clips)]
  SW -->|Background updates and audio| Worker
  Learner -->|Account sync, invitations and usage| Worker
  Learner -->|After a complete save| Checkpoint[Format 2 checkpoint builder and reader]
  Worker --> D1[(D1)]
  Worker --> R2[(Immutable objects)]
  Worker --> Google[Google sign-in]
  Worker --> Resend[Email codes]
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
```

An attempt says someone tapped the link. It cannot tell us whether GitHub received a report.
See [0150](../decisions/0150-issue-attempts.md) and [invitations](invitations.md).

## TARGET

```mermaid
flowchart LR
  Checkpoint[Phone checkpoint] -.-> Store[Per-account SQLite verification and cleanup]
  Store -.-> Sessions[Sign-in sessions]
  Cron[Reminder cron] -.-> Retention[Usage and report cleanup]
  Health[Admin Health] -.-> Alerts[Owner notifications]
```

Dashed lines show proposals. No notification leaves Health today.
