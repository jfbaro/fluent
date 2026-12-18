# 0238 Share only immutable release files at the edge

Accepted on 18 December 2026. Implements the public part of 0154, section 14.5.

Enable [Workers Cache](https://developers.cloudflare.com/workers/cache/configuration/)
on both sites. Allow shared caching only for successful, public immutable objects.
Make every other response private or uncacheable at the Worker boundary, even a
redirect, an error or a future API that forgets to set a header. Keep the page's
ETag and the stable service worker address. No release or phone protocol changes.

A hit avoids the Worker and R2. The first read of each version is cold. Measure
cache misses and the extra lookup on private routes in staging before release.
Disable the setting on both sites to return to the original origin path.
