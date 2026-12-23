# 0536 The Worker leaves out the code that reads certificates

Accepted on 22 December 2026. Refines [0531](0531-the-worker-is-minified.md) and [0534](0534-passkeys-for-learners.md).

**Context.** Passkeys took the Worker from 195 to 551 KiB. Cloudflare reads and starts the whole script each time it opens a
new copy, and the first request there waits for it. On staging, the start that Wrangler prints went from 8 ms (generation
37, the last without passkeys, not yet minified) to 27 ms (generation 38), and the slowest 1% of starts on the dashboard from 30 to 107 ms. That is a small
sample, read minutes after the deploy, but it follows the size.

Almost half of what came with [SimpleWebAuthn](https://simplewebauthn.dev) reads certificates, which tell a site what model of
device made a key. Fluent asks for no such proof (`attestationType: 'none'`), so browsers take the certificates out of the answer, and
that code had nothing to read.

**Decision.**

1. **The certificate packages stay out of the bundle.** `alias` in the Wrangler files replaces six packages with one small file of
   ours, `worker/src/sign-in/no-certificates.ts`. `shareWorkerSettings` gives both sites the same list, as it does `minify`, and
   the unit tests, the load test and the crowd test use it too, so they run what ships. An answer that brings a certificate anyway is
   refused. When a new version of the library asks for something the file does not have, the build stops and names it.
2. **The library starts with the first passkey request.** `passkeys.ts` loads it with a dynamic import, so no other request waits
   for it. The question a sign-in begins with is what loads it, and the signed answer usually finds it ready.
3. **The Worker has a size budget**, 415 KB as uploaded, in `npm run check:size`, which every pull request runs. `npm run build` makes the bundle with
   the same Wrangler dry run as a deploy.

**What is checked does not change.** The library's own code still checks the origin, the site's name, the question, the
person, the use count and the signature, and it still reads the two numbers of an ES256 signature. No cryptography here is ours.
One answer is treated differently, and more strictly: a well-made certificate was accepted before, and proved nothing, because
Fluent trusted no maker in particular. Now it is refused. A key that signs for itself, which browsers may pass on, still works.

**Measured** on 22 December 2026 on a cloud machine, with the bundle Wrangler makes (Node 22, a new process each time, the middle of 40):

| | Before passkeys | Whole library | No certificates | And loaded on use |
| --- | --- | --- | --- | --- |
| Uploaded | 195 KiB | 551 KiB | 390 KiB | 395 KiB |
| Read and compiled | 4.4 ms | 17.5 ms | 10.0 ms | 9.0 ms |
| Started | 0.5 ms | 14.7 ms | 3.8 ms | 0.7 ms |

In Cloudflare's runtime on the same machine, the routes that have nothing to do with passkeys cost the same CPU before and after, once a
copy is running. One passkey check costs the library under a millisecond. The first question in a new copy costs about 4 ms more,
because it loads the library.

**Why both steps.** Cloudflare gives a start its own limit of one second, and a request 10 ms of CPU on the Free plan
([limits](https://developers.cloudflare.com/workers/platform/limits/)). Loading the whole library on use would have moved
up to 24 ms from the start into a passkey request. Without certificates, that is the 4 ms above.

**Not chosen.**

- A lighter library. `@passwordless-id/webauthn` has no dependencies, but it keeps keys in another form, takes the public key from
  the browser's summary rather than from the signed data, and one person maintains it. `@oslojs/webauthn` only reads the answers and
  leaves the checks to us.
- Replacing the reader of the ES256 signature too. It would save about 100 KiB and 5 ms, and it is part of checking a signature.
- `overrides` in `package.json`, which would keep the packages off the disk as well: npm reads a local path there from inside the
  package that asks, not from the repository.

**Trade-offs.** Someone whose browser passes on a certificate nobody asked for cannot make a passkey, and has Google and the email code. The
two lists of packages, in `worker/wrangler.jsonc` and `tools/release/sites.mjs`, have to match, and a test compares them.
A size budget says nothing about slow code that is small.

**Not measured.** The real start on Cloudflare: read it at the next staging deploy, against 107 ms and 27 ms.

**Cost.** None. The build takes about a second longer.
