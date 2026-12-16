# 0154 A traffic spike never slows a normal day

**Status.** Accepted (the rule). Recorded on 16 December 2026. The rule is the owner's; the measures in
[scale](../operations/scale.md) section 14 are proposals, each with its own decision record when built. Open: how long
a code works in High load mode (30 minutes proposed; the owner first said 2, but codes already work 10).

**Context.** The owner asked what happens if a wave of new people arrives at once (the Slashdot effect, or "hug of
death": Fluent on CNN). Today a busy second at Resend (10 requests a second) can show "We cannot send codes right
now", and each audio clip reads the session from D1, the one database every flow shares. The owner wants learners
already here to stay happy and new ones to get in, slower if need be, but never meet an error, and said firmly that
this must not cost a normal day anything: a spike is rare, a normal day is every day.

**Decision.**

- **Nothing added for a spike may slow a normal day.** A protection either costs nothing until a limit is near, or makes
  a normal day faster too. Each change states the time it adds on a normal day; the target is none.
- **Learners already signed in come first.** No spike control applies to an existing session: launch, study, saving
  progress and the clips of the cards on screen are never refused to make room for new people.
- **New people wait, they are not refused with an error.** When a limit is near they see a calm note with the expected
  wait, Google offered as the faster way, or a time to try again; never an error screen.
- **Emails: send at once, queue only the overflow.** The code email goes out in the request, exactly as today; only
  when Resend says it is busy does the email go to a queue that sends it a moment later. No counter or extra call on a
  normal day.
- **High load mode**, a switch in Admin (Off, On, Automatic) that turns on by itself when emails wait more than a
  minute: a calm note on the code screen in every language, a longer code window, Send again after 120 s with the
  previous code still working, Google first, Full library downloads paused. It changes only times and words, never
  learner data, and the server enforces each time, so older installed phones keep working.

**Considered.** Pacing every email through a queue: simpler to reason about, but it adds the queue's wait to every
sign-in, which the owner ruled out. A fixed limit on sign-ups an hour: it refuses people even when there is room.

**Consequences.** The steps in [scale](../operations/scale.md) section 14.8 follow this rule, and a staging load test
(section 14.7) proves it before a planned launch. Related: [0014](0014-open-sign-up-and-abuse-protection.md),
[0045](0045-sign-up-red-button.md), [0107](0107-resend-emails-sign-in-codes.md),
[0155](0155-alerts-reach-the-owner-off-email.md).
