# 0422 A test checks that every module says what it is for

Accepted on 20 December 2026. Enforces [rule 63](../commandments.md#3-names) under
[rule 53](../commandments.md#12-sustained-performance) (gate what can be checked).

Rule 63 asks every source file to open with one or two sentences on its job. On 20 December, 49 modules did not: 31
had the comment below their first imports and 18 had none. Nothing checked the rule, so it drifted.

**Decision.** `tools/quality/module-headers.test.mjs` reads every tracked module in `apps`, `worker`, `packages` and
`tools` and fails when its first line, after a shebang or inside a component's first `<script>`, is not a comment.
Tests, type declarations and build configuration are left out. The test runs with `npm test`, so the pre-push hook
and every pull request run it.

**Cost.** About 60 ms per run. It checks that a comment comes first, not that the comment is good; review still does
that.
