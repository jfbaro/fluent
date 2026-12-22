# 0514 A contract: each promise has an ID and tests that carry it

**Accepted** on 21 December 2026. Extends [0380](0380-property-tests.md) and
[0510](0510-the-rule-of-done.md).

Fluent had over 700 browser cases and no way to ask what they prove. A journey could stay
after its feature changed and fail in Full hours later. A promise in the requirements could
have no test, and nobody knew.

[The contract](../product/contract.md) lists what a learner or an administrator can count
on, one sentence each, with an ID such as `C-STUDY-07`. The tests that prove a sentence
carry its ID, as a tag on a journey or at the end of a property test's name. Each promise
says which proof it needs: a journey, a rule on generated cases, or a journey that watches
the motion itself (`@frames`).

`tools/quality/contract.mjs` checks both ways. On each pull request, a promise without its
proof fails, and so does a test that points to a promise that is gone. In Full, the job
**Every promise proved** reads the reports of all eight parts: each promise must have passed
in Chrome and in Safari in that run. A skipped test proves nothing. The one promise only
Chrome can prove says why.

It starts with Study, Listen, sign-in, progress, updates and Admin. Library, Progress and
Settings follow when they change. Not every test needs a promise: regression tests keep
fixed bugs fixed, and the rest covers detail.

The cost is one more list to keep. It replaces nothing in the requirements, which still
describe the app; when they disagree, one of them has a bug.
