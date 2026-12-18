# 0222 Guide the owner through promotion setup

Accepted on 18 December 2026. Extends [0081](0081-publish-to-production-from-staging.md).

Show the two token pages and the remaining choices in Terminal. Open them on a Mac
and prefill the GitHub request for Actions write. The owner selects only Fluent.
Require an explicit paste into the hidden prompt. Reading the clipboard on an empty
answer could send an unrelated secret to the wrong service and erase it.

Keep the workflow check read-only. A write probe could enable a workflow an owner
disabled deliberately. Reading a public workflow cannot prove permission to start it.
Explain this limit and keep the existing deployment checks. Setup never starts a release.
