# 0517 Every Monday, four numbers

**Accepted** on 22 December 2026. The last step of the stability plan the owner approved on 21 December.

**Why.** From 18 to 21 December most Full runs were red and nobody could say whether it was getting better. The
owner felt it as "I fix one thing and another breaks". A feeling cannot show that a rule works.

**Decision.** The workflow Weekly report runs `npm run report:weekly` on Monday at 11:07 UTC and writes one page:

| Number | Target |
| --- | --- |
| Full passes on the first try, over the last ten | 9 of 10 |
| Pull requests merged between a red Full and the next green one | 0 |
| Of those, the ones that changed only tests, tools or documents | 0 |
| Half of the pull requests reach `main` within | 30 minutes |

Below them: the tests that failed, those that passed and failed on the same commit first; sizes at 97% of their
budget or more; dependency updates waiting; and the leads of [0516](0516-consolidate.md).

It gates nothing. A gate on a trend would block a correct change for the week before it.

**Where it starts.** On 22 December: 0 of the last 10 Full runs green, 33 pull requests merged after a red one, 14
of them only for tests, tools or documents, and half of 267 pull requests in `main` within 11 minutes. Before 0511 a
pull request ran 30 journeys, so 11 minutes also shows how little was checked. Expect it to rise and stay under 30.

**What it cannot say.** It counts every pull request merged after a red Full as a repair, also one that had
nothing to do with it. It says a test failed, not whether the test or the app was wrong.
