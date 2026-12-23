# Fluent documentation

## Which document wins

Apply the priority order in [commandments](commandments.md). When two documents disagree, the higher one decides.

1. [Decisions](decisions/README.md): choices made while building, numbered and preserved. Follow the current scope and supersession notes ([0248](decisions/0248-current-documentation.md)).
2. [Mockups](design/README.md): layout, hierarchy and wording of every screen, Day and Night.
3. [Cache, offline-first and release specification](architecture/cache-offline-release-spec.md).
4. [Recorded audio specification](audio/audio-pipeline-spec.md).
5. [Product requirements](product/requirements.md): what Fluent does and the quality bar.

## Map

| Folder | Contents |
| --- | --- |
| [`done.md`](done.md) | When a change is done: ten items, checked on every pull request, and how to merge |
| [`commandments.md`](commandments.md) | The rules every change follows: reuse, shape, names, structure, security, performance, design, accessibility, tests |
| `decisions/` | Decision records, numbered from 0001 |
| `product/` | Product requirements, and the [contract](product/contract.md): each promise and the tests that prove it |
| `design/` | Mockups (Day screens as PNGs, the first PDF, overview sheets, the Night study screen) and the built app rendered in Day and Night |
| `architecture/` | [How the code is organised](architecture/README.md#code-layout), [AS-IS and TARGET](architecture/system-diagrams.md), [Fluent as a PWA: optimisations and limits](architecture/pwa.md), storage, invitations, release specification and Worker routes |
| `audio/` | Audio specification; how Listen's recordings reach a release ([`listen-recordings.md`](audio/listen-recordings.md)) |
| `catalog/` | The published catalog and how to change it |
| `operations/` | Deploy, invite, release, roll back, test, [the Cloudflare account guide](operations/cloudflare.md), set up Sign in with Google, read what goes wrong on phones ([`health.md`](operations/health.md)), [test coverage](operations/test-coverage.md), [local load test](operations/load-test.md) and [dated capacity estimates](operations/scale.md) |
| `quality/` | The register of fixed bugs and the tests that keep them fixed; the acceptance walks of the study card and Listen; [ten minutes on a real iPhone](quality/iphone-script.md); [a prompt for an independent review](quality/review-prompt.md) |
| [`backlog.md`](backlog.md) | What is planned, in order |

Performance: [what keeps Fluent fast, light and cheap](quality/optimisations.md), each with its check, the [benchmark protocol](quality/performance-protocol.md) and the [dated platform optimisation register](quality/platform-optimisations.md).
