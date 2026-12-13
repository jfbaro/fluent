# 0040 Engineering commandments

**Status.** Accepted.

**Context.** Fluent is built by the owner with several coding agents (Claude Code, Codex and others), often many at
once. The rules for how code is written were spread across `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, the
requirements and about forty decision records. Each tool read a different part, and the same behaviour started to
appear in more than one place (the Reduce Motion check is written out in six files).

**Decision.** [`docs/commandments.md`](../commandments.md) is the one short list of rules every change follows:
write it once, shape (cohesion, single responsibility, separation of concerns, bounded contexts, loose coupling,
refactoring fearlessly), names, structure, security, offline first, performance, design and UX, accessibility, tests, and how
changes land. Each rule says why. The owner's first rule: behaviour used in two or more places becomes one
well-named function, module or component with a single job.

`AGENTS.md` (read by Codex and other agents) and `CLAUDE.md` (read by Claude Code) both point to it, and the pull
request template asks for it. The commandments gather rules that already exist; where a decision record is more
specific, the decision wins.

**Consequences.** A reviewer can point to a numbered rule instead of re-explaining it. Pull requests that touch
duplicated code fold the copies together, so some will be slightly larger. Changing a commandment needs a new
decision record, like any other change of direction.
