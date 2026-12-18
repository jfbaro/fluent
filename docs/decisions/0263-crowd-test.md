# 0263 Check every learner's end state with a crowd on a local Worker

Accepted on 18 December 2026. Adds a correctness check beside the load test
of 0244. Proves the rules of 0115, 0233 to 0236, 0240 and 0262 together.

The load test of 0244 measures how fast the Worker answers. It gives each
account one phone, checks only that each save was acknowledged and leaves
out the scheduled jobs, sign-in email and restarts. The unit tests prove
each rule alone, often with a stand-in store that answers one request at a
time. Nothing checked that many learners on many phones, saving at the same
moment, end with exactly what they did.

`npm run test:crowd -- 50` (also `200`, `1k` and `3k`) does that on a local
Worker in workerd, with fresh D1, R2 and SQLite learner stores, on loopback
only. It never reaches a site, and Resend is a stand-in on the same machine.

- Each learner has one to three phones running the app's own progress
  code. A person studies on one phone at a time, but the phones save
  whenever they like, so they often save at the same moment.
- Some accounts exist before the run, some sign up in a burst two seconds
  in, and some have a history in the old D1 table with old cookies. Some of
  those never come back, so only the nightly copy moves them.
- While they study, the cleanup and copy job runs every five seconds, the
  minute tick runs, two learner stores restart every 1.5 seconds and the
  whole Worker restarts once. One in ten saves loses its answer, is sent
  twice or never arrives. Some learners take a new phone halfway, which
  restores while the other phones keep saving. At the end everyone has been
  offline for two days and comes back at the same moment.
- The stand-in Resend refuses more than ten requests a second, answers a
  repeated key once, fails some sends and loses some replies on purpose.
- At the end every phone and a fresh phone per account must match what the
  learner did, card by card. The store must hold every confirmed batch under
  its number, with no gap and nothing another account sent. Usage must be
  the last accepted revision, closed days must have exact totals, and old D1
  progress must be gone 30 days after each verified copy.
- Every number in the report's "Must be zero" table must be zero, every
  failed request must fall inside a planned restart, every code must sign in
  once and never twice, and quiet codes must leave before the answer.

The test entry wraps the Worker with a store that can restart on request
and report what it holds, and with routes that prepare accounts. These need
a random secret and exist only in the test bundle, as in 0244.

The first runs found R272: a phone that rated a card of a personal
expression deleted on another phone made the card again. A local timing on
one machine is not Cloudflare's. Run it before a change to progress, sign-in
or the scheduled jobs, and keep the report in `docs/quality/load-tests/`.
