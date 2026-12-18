# 0154 A traffic spike never slows a normal day

**Current scope.** The proposed mail buckets and queue are superseded by [0240](0240-paced-mail.md). See
[0238](0238-immutable-edge.md) and [0239](0239-clip-pass.md) for caching, [0241](0241-high-load.md) for timing
and [0243](0243-sign-up-pace.md) for admission. The local exercise in [0244](0244-isolated-load-test.md)
leaves live capacity unverified.

**Status.** Accepted (the rule). Recorded on 16 December 2026. The rule is the owner's; the measures in
[scale](../operations/scale.md) section 14 are proposals, each with its own decision record when built. The code window (10 minutes, counted from
sending) and the pace of 8 emails a second with a queue that never refuses are the owner's choices of the same day.

**Context.** The owner asked what happens if a wave of new people arrives at once (the Slashdot effect, or "hug of
death": Fluent on CNN). On 16 December a busy second at Resend (10 requests a second) can show "We cannot send codes right
now", and each audio clip read the session from D1. Since 0235 the store handles routed sessions. The owner wants learners
already here to stay happy and new ones to get in, slower if need be, but never meet an error, and said firmly that
this must not cost a normal day anything: a spike is rare, a normal day is every day.

**Decision.**

- **Nothing added for a spike may slow a normal day.** A protection either costs nothing until a limit is near, or makes
  a normal day faster too. Each change states the time it adds on a normal day; the target is none.
- **Learners already signed in come first.** No spike control applies to an existing session: launch, study, saving
  progress and the clips of the cards on screen are never refused to make room for new people.
- **New people wait, they are not refused with an error.** When a limit is near they see a calm note with the expected
  wait, Google offered as the faster way, or a time to try again; never an error screen.
- **Emails: Fluent never sends Resend more than 8 requests a second** (Resend allows 10). The pace is counted in D1
  (one short round trip, invisible beside Resend's own answer). With a free slot and nobody waiting, the code email
  goes out at once, as today. Otherwise it joins a queue that never refuses it, and one consumer sends the queue at
  the same pace, up to 100 emails a request with Resend's batch call (up to 800 a second).
- **All of it lives in one mail module.** Callers make one call, as they call `sendEmail` today, and get one of three
  answers: sent now; queued, with the expected wait in seconds; or try later, with when (only Resend's monthly limit).
  The pace, the queue, retries, the batch call and the wait High load mode reads stay behind that call. A caller can
  register two small answers for its kind of email: whether it is still wanted before sending, and what to do once it
  went out (for a code: start its 10 minutes). Nothing else in the app knows a queue exists.
- **A code always has its full 10 minutes.** The 10 minutes start when the email actually goes out, so a code that
  waited in the queue never arrives expired. The window does not grow in High load mode.
- **New people are told to try later only at limits the owner set or pays for:** the daily cap, the red button, the
  optional pace for new accounts, or Resend's monthly limit. Then the calm screen offers Google. A long wait in the
  queue is shown with the expected arrival time, never turned into a refusal.
- **High load mode**, a switch in Admin (Off, On, Automatic) that turns on by itself when emails wait more than a
  minute: a calm note on the code screen in every language, Send again after 120 s with the
  previous code still working, Google first, Full library downloads paused, progress saved every 15 minutes instead of
  about 5. It changes only times and words, never
  learner data, and the server enforces each time, so older installed phones keep working.

- **What the app may do by itself.** Only actions that are reversible, change no learner data and switch back by
  themselves: pacing and queueing emails, High load mode, pausing Full library downloads, saving progress less often,
  alerts. Raising the daily cap or Resend's spending, the red button, plan changes, blocking, deleting and deploys stay
  with the owner ([scale](../operations/scale.md) section 14.8 walks a spike with nobody awake).
- **The pace is counted in D1**, which a code needs anyway; it adds under 1% of D1's work on a spike. Behind the mail
  module it can move to a Durable Object later without any caller changing.

**Considered.** Every email through the queue: simpler to reason about, but it adds the queue's delay to every
sign-in, which the owner ruled out. Reacting only to Resend's 429: Fluent would go over Resend's limit first. One
Durable Object as the counter: exact too, but a trip to wherever it lives on every code. A fixed limit on sign-ups an hour: it refuses people even when there is room.

**Consequences.** The steps in [scale](../operations/scale.md) section 14.9 follow this rule, and a staging load test
(section 14.7) proves it before a planned launch. Related: [0014](0014-open-sign-up-and-abuse-protection.md),
[0045](0045-sign-up-red-button.md), [0107](0107-resend-emails-sign-in-codes.md),
[0155](0155-alerts-reach-the-owner-off-email.md).
