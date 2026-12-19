# 0310 Take the action CPU baselines from the runner that checks them

Accepted on 19 December 2026. Amends [0203](0203-action-costs.md) for CPU only. Row, R2 and request
limits are unchanged.

## Decision

The CPU baselines in `tools/quality/action-budgets.json` come from Full's own Linux runner, not from a Mac. Each
limit is three times that median, with a 60 ms floor for a server action. Offline actions stay at zero.

## Why

Full on 621ce69 stopped at Admin Health: 61 ms against a 60 ms limit. Its baseline of 6 ms was measured on an arm64
Mac. The same check on e55efc7, one Linux run earlier, measured 27 ms. Locally on Linux, e55efc7 and 621ce69 both
gave 37 to 59 ms over six samples, so the code did not change. The other Admin reads ran at 13 to 40 ms on the runner
against limits of 60 or 65 ms. They were one slow runner away from the same failure. A gate that fails on runner
speed teaches people to rerun it, which 0198 forbids.

Three times the runner's median still catches a real regression, such as a new query per row or a parse of every
day, while it tolerates the twofold swings seen between two runs on the same commit.

## Costs

- Some limits rise (Admin Health 60 to 183 ms, Admin Security and Usage 65 and 60 to 120 ms). Others fall (study and
  save 80 to 60 ms, reconnect 120 to 60 ms).
- A new runner image can still shift every median. Re-baseline from a Full run, with both runs in the pull request.
