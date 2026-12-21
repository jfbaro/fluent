# 0431 Treat a short library pack as an interrupted download

**Accepted.** Applies [0351](0351-library-packs.md) to both ways a download can end early.
Extends [0428](0428-interrupt-the-pack-body.md).

[WebKit](https://github.com/jfbaro/fluent/actions/runs/50691983726/job/156421757424) requested the
interrupted pack only once. We reproduced that result when the response body was readable but short.
The service worker treated a failed read as an interruption. A short read went straight to fetching
each recording separately.

Compare the bytes received with the bytes due for this request, including a range. A short response
uses the same recovery as a broken stream, before writing any clip. Keep the existing attempt limit,
integrity checks and fallback for a missing, oversized or corrupt pack. A test interrupts a whole pack
so a 200 response cannot be mistaken for a server ignoring a range request.

To stay inside the 12 KB service worker budget, share response checks between packs and files.
Use the existing map of recording addresses to identify packed files. Every digest in that map
belongs to one pack when the release offers packs.
