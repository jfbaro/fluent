# 0530 Cloudflare settings are written down, and the record is kept true

Accepted on 22 December 2026. Amends [0456](0456-staging-beacon.md) and the Cloudflare paragraphs of
[deploy.md](../operations/deploy.md).

The owner asked for every Cloudflare setting Fluent needs to be documented, with the reason for each, so Fluent can move to
another Cloudflare account one day. Reading the live account against the records found seven places where they disagreed
(listed in the guide). Parity ([0077](0077-staging-runs-like-production.md)) cannot see any of them: it compares Wrangler files,
secret names and two Admin settings, not the zone, the registrar or the notifications.

**Decision.**

1. [`docs/operations/cloudflare.md`](../operations/cloudflare.md) is the record of every Cloudflare setting Fluent depends on:
   the value, why, what breaks without it and who sets it (code or hand). A Portuguese reading copy,
   [`cloudflare.pt-BR.md`](../operations/cloudflare.pt-BR.md), sits beside it for the owner; the English file wins if they differ.
   It holds no secret, token, account or zone id, or personal address: the repository is public.
2. A change to a Cloudflare setting updates that file in the same change.
3. The sharing of one zone by both sites is stated plainly: a zone setting or rule reaches staging and production together. Only a
   Configuration Rule or a Worker setting can be limited to one hostname.
4. On 22 December 2026 the zone got what the records had promised or the owner asked for: the sign-in rate limiting rule of
   [0014](0014-open-sign-up-and-abuse-protection.md) (20 requests per 10 seconds per IP, block for 10 seconds, the Free plan's one
   rule), Web Analytics off for **both** hostnames (0456 said staging only), Always Use HTTPS, a minimum of TLS 1.2 and the
   HTTP DDoS attack alert.
5. Left off on purpose, with the reasons in the guide: Bot Fight Mode, 0-RTT, Early Hints, Speed Brain, Smart Placement and any
   edge rewriting of Fluent's files. Turnstile and the other missing secrets wait for the owner.
6. The owner decided on 22 December 2026 to stay on the Free plan, and turned DNSSEC on that evening, once staging generation 37 was verified. The guide
   says when to look at the plan again (the triggers of [scale.md](../operations/scale.md)) and how to turn DNSSEC on, check it
   and undo it (remove the DS record first, wait, then stop signing).

**Why not a tool that reads the zone.** The values are few and change rarely, a tool needs an API token with read access to the
whole account, and the owner does not want one more credential. The guide lists the dashboard page for each table, and the
disagreement table is the first thing to re-check after any Cloudflare change.

**Cost.** One more file to keep true, checked by reading. If it drifts, the account is still right: the guide only records it.
