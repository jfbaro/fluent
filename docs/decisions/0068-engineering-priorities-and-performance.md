# 0068 Engineering priorities and sustained performance

**Status.** Proposed, 13 December 2026. Number subject to merge-time allocation.

**Context.** Fluent must feel handcrafted and remain safe to evolve. Browser limitations and workarounds change
as WebKit, Chromium and operating systems evolve.

**Decision.** Extend [0040](0040-engineering-commandments.md) with the priority order and sustained rules in
[commandments](../commandments.md). Keep the commandments authoritative; agent instructions link to them.
Require dated evidence, a fallback and retirement conditions for platform-dependent optimisations. Review them
before each release and relevant platform update. Use the [protocol](../quality/performance-protocol.md) and
[register](../quality/platform-optimisations.md).

**Consequences.** No production behaviour, budget, cost ceiling or release semantics change. Timing remains
report-only until repeatability is demonstrated. Changes land in small reviewed pull requests. Accept this
decision only after review.
