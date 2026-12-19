# 0019 Cost ceiling: Fluent cannot run up a Cloudflare bill

**Current scope.** The read ceiling applies to serving a file. A HEAD uses one metadata read. A valid range
can add a body read. A hit can avoid R2 under [0238](0238-immutable-edge.md) and [0239](0239-clip-pass.md).
Publishing verifies many objects separately.

**Status.** Accepted, refined by [0073](0073-getting-the-most-from-http3.md): a whole file now takes one R2 read
(`get`); a HEAD request or a byte range still takes two.

**Decision.** While Fluent runs on Workers Free, its design keeps every Cloudflare product inside the free allowance,
so the account cannot be charged; when traffic passes the free limits, the service stops for the rest of the UTC
day instead. Two rules protect that, and nothing may break them:

1. **The R2 bucket is never public.** No `r2.dev` address and no custom domain on the bucket: every object is read
   through the Worker.
2. **A request reads R2 at most twice and never writes to it.** A code file, a text shard or an audio clip costs
   one `head` and one `get`; the learner page costs one `get`. Only the owner's publishing (token-protected) writes.
   `worker/src/release/objects.test.ts` fails if a change breaks this.

**Why that is a ceiling** (Cloudflare's published limits, checked December 2026):

| Product | Free plan | What happens past it |
| --- | --- | --- |
| Workers | 100,000 requests a day | Requests fail with error 1027 until midnight UTC; no charge |
| D1 | Daily row and storage limits | Queries fail; no charge |
| Workers Logs | 0.5 GB a day | No more logs that day; no charge |
| R2 | 10 GB-month stored, 1 million writes and 10 million reads a month | Billed, once a payment method is on file |

At most 100,000 requests a day, each reading R2 at most twice, is at most about 6.2 million reads a month: under the
10 million free. Writes and storage grow only when the owner publishes; the code of a release is about 2.5 MB and the
whole recorded audio is far below 10 GB. Installed phones keep studying offline while the Worker is stopped.

**Second line.** A Cloudflare budget alert at US$ 1 (Manage Account › Billing › Billable Usage) emails the owner if
any usage-based charge appears. It warns; it does not stop anything.

**What Cloudflare does not offer.** Spending limits that block usage exist only for Workers and Durable Objects on
paid usage, and they do not cover R2. Budget alerts only send email.

**When Fluent moves to Workers Paid** (needed for email codes, [0008](0008-sign-in-code-delivery.md)), the 100,000
a day cap disappears, so before that move: a Workers spending limit of US$ 10 in Spend Management, and a meter in the
Worker that counts R2 reads and writes per UTC month in D1 and stops serving audio (phones fall back to the device
voice, [0006](0006-device-voice-until-recordings-exist.md)) before R2 leaves its free allowance. See the
[backlog](../backlog.md).
