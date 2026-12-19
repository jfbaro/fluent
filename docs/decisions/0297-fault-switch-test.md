# 0297 Give the phone a real offline interval in the fault switch test

Accepted on 18 December 2026. Keeps the privacy rule in 0116.

[Full on cb1c5fe8](https://github.com/jfbaro/fluent/actions/runs/50419246307/job/155565659263)
showed the first upload returning diagnostics off about 100 ms before the test raised its first error.
The phone correctly discarded the details. The test expected it to be unaware of the change.

Take just the learner offline while Admin turns details off. Record the first fault,
reconnect, and check that the server keeps no details and the phone stops collecting
them even after reload. The counters still work. Keep the original limits and assertions.
