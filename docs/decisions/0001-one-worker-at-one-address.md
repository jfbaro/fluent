# 0001 One Worker at one address

**Current scope.** One Worker per site serves both addresses
([0123](0123-fluent-has-its-own-address-and-the-old-one-stays.md)). The storage and cache rows below are
amended by [0234](0234-learner-store.md), [0235](0235-session-routing.md), [0238](0238-immutable-edge.md) and
[0239](0239-clip-pass.md) and [0306](0306-learner-page-at-the-edge.md): the page is now kept at the edge and purged
on publish, and `/sw.js` answers 304 when unchanged.

**Decision.** A single Cloudflare Worker named `fluent` serves the whole product on one address:

| Path | Served from | Cache policy |
| --- | --- | --- |
| `/` and learner routes | Current publication HTML, an immutable object in R2 selected by the highest generation in D1 | `no-cache`, revalidated |
| `/sw.js` | Worker Static Assets, stable URL | `no-cache`, revalidated |
| `/assets/*`, `/content/*`, `/releases/*`, `/audio/*` | R2 bucket `fluent-objects`, content-addressed, never overwritten | one year, `immutable` |
| `/admin/*` | Worker Static Assets | HTML revalidated, hashed files immutable |
| `/api/v1/*` | Worker code and D1 `fluent-core` | `private, no-store` |

**Replaces.** The Cache spec's separate `learn.` and `admin.` origins and its zone CDN with Cache-Tag purge
(sections 3.1 and 8.1), and the v7 plan to keep audio bytes in a second D1 database.

**Why.** The owner chose one address with `/admin`. The Worker reads the live publication pointer from D1
on each HTML request, so a publication is visible immediately without any edge HTML cache to purge.
R2 keeps every published object, which Workers Static Assets does not, so a device pinned to an older
release can still fetch what it needs. Audio in R2 removes the D1 size limits.

**Consequences.** The learner service worker ignores `/admin` navigations and admin-initiated requests, so the
admin stays online-only and outside the learner's offline guarantees. If a custom domain is added later,
the same Worker is attached to it; nothing else changes.
