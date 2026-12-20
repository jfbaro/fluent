# 0343 Count the drawn install steps' file in the first install's cost

Accepted on 20 December 2026. Changes one row of [0203](0203-action-costs.md); every other limit stays.

## Why

The drawn install steps ([0361](0361-drawn-install-steps.md)) live in their own file, `InstallScene`, so the first
card never waits for them. A first install still stores every file of the offline release, so it now reads one more
object from R2 and makes one more Worker request. Full's runner measured it on 992421c: 62 R2 reads against a limit of
61, and 70 requests against 69. Nothing else moved. Local runs here read 4 more than the runner on every commit,
including 97504df, which passed Full, so the limits come from the runner (0310).

## Decision

The first sign-in and offline install may read R2 62 times (was 61) and make up to 71 Worker requests (was 69;
observed 70, was 68). The extra read happens once per new phone, far below R2's free reads.

## Costs

A later file split costs one more read and request at first install. Raise this row only with the runner's
measurement, as here.
