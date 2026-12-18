# 0249 Count the first automatic save in installation

Accepted on 18 December 2026. Amends [0216](0216-measure-first-use.md).

In [Full](https://github.com/jfbaro/fluent/actions/runs/50336301440/job/155276889082)
one phone made 67 requests during installation and two during Study.
Delaying sign-in and the first sync locally reproduced the extra request.
The initial progress sync and usage upload start independently. Either can
finish first.

Have the cost test observe both successful responses before rating a card.
This can extend the test by the time the slower upload takes. Keep every
request in the total and keep the limit of one request for Study and Save now.
The phone still opens and studies without waiting for either upload.
