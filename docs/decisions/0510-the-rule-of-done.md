# 0510 One rule for when a change is done

**Accepted** on 21 December 2026. Amends [0040](0040-engineering-commandments.md),
[0041](0041-trunk-based-development.md) and the use of R numbers.

Fixing one thing kept breaking another. Two checklists with about 35 boxes said what a
change needs, and nothing read the answers. An agent that forgot a box still merged.

- [`docs/done.md`](../done.md) holds the whole rule in ten items. Every agent reads it
  first. It replaces the checklist of the commandments and the one of the pull request
  template. The commandments stay as the reasons.
- The job **Done** reads each pull request against it and says in one sentence what is
  missing: the areas the change is about, a file outside them without a reason, a fix
  without a test, changed behaviour without its promise, diagrams that may be out of
  date, what ran and what did not. It checks that something was written. A reviewer still
  judges whether it is true.
- Only one agent brings changes into `main` at a time, on top of the latest `main`. A
  merge that lands in between can undo what the checks proved.
- R numbers are for bugs a person could see in the app. A fix to a test or a tool keeps
  its test and takes no number. The numbers already given stay.

Dependabot writes its own descriptions, so Done skips it. Its changes run every journey
and the update rehearsal ([0511](0511-journeys-of-the-area.md)).

The cost is a few lines to write in each pull request, and agents wait for their turn to
merge.
