# 0245 Check refusals against disposable accounts

Accepted on 18 December 2026. Extends 0204, 0235 and 0240.

Run the account checks on the candidate in the unit job of Full and
on pull requests. Staging still serves an earlier commit at that point.
Using a live account for these checks could spend its allowance, change
a submission or end a session.

Use the Worker router, the migrated in-memory database and separate
learner stores. Check what survives each refusal as well as the response.
Set a counter near its limit in the fixture to check the last permitted
attempt. Use only codes issued by the local relay. This costs a few
more unit tests. It cannot tell us what the live firewall allows.
