# 0516 One command after a batch: what was left behind

**Accepted** on 22 December 2026. Extends [0510](0510-the-rule-of-done.md). Part of the stability plan the owner
approved on 21 December.

**Why.** The owner wants to ask for a few corrections, one after another, and then say two words: consolidate, and
verify. Each pull request already passes its own checks. What they miss is what several changes leave between them: a
picture whose record was rewritten, a counter nobody counts, code that survives because a test still calls it.

**Decision.** `npm run consolidate` runs the quick checks and the build together, then searches the whole
repository for leftovers and prints them as leads. It changes nothing and takes about a minute. Verify is
`npm run test:full`. [The rule of done](../done.md#when-a-batch-is-complete) gives the order.

What a machine can decide alone is a test, so it stops the pull request: a document naming a file or
command that is gone, a file named outside the table, a design token nothing reads, a skipped test with no reason, a
rule cited by the wrong number. What needs judgement is only a lead. The first run found
two documents nothing linked to and two commands nobody mentions.

**What it does not do.** It does not remove anything. Tests, features and copy leave after the owner has
seen the list. It cannot tell a true sentence in a document from a stale one, or good Portuguese from bad: that is
still read by whoever consolidates.
