# 0027 Fluent lives at fluent.jfbaro.workers.dev

**Status.** Superseded by [0123](0123-fluent-has-its-own-address-and-the-old-one-stays.md): Fluent has its own address, and this one stays.

**Context.** A custom domain costs money each year and is needed only for email sending and for Google to show the
name Fluent on its consent screen.

**Decision.** Fluent is served at `https://fluent.jfbaro.workers.dev`, the free address Cloudflare gives the
Worker. The learner app is at `/`, the admin at `/admin` ([0001](0001-one-worker-at-one-address.md)).

**Consequences.**

- No email can be sent from Fluent's own address ([0008](0008-sign-in-code-delivery.md)).
- Google's consent screen shows the `workers.dev` address instead of the name Fluent.
- Moving to a domain later changes the address of the installed app, so learners would install it again. Their
  history moves with a backup file ([0002](0002-learning-history-stays-on-the-device.md)).
- Items that need a domain stay parked ([0010](0010-parked-items.md)).
