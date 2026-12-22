# 0456 Keep the analytics script out of staging

**Accepted, amended by [0530](0530-cloudflare-settings-are-written-down.md)** (the rule now covers both hostnames). Narrow the dashboard advice in 0123. On staging the proxy
added a script that Fluent blocks. Chrome reported the same refusal twice.

Turn off automatic Web Analytics injection only for the staging hostname.
Keep Fluent’s policy, compression and own usage switch (0011). A zone-wide
change could affect production and unrelated sites. Verify the public page
in a clean browser because a local build never sees the injected script.
