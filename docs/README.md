# Fluent documentation

## Which document wins

When two documents disagree, the higher one decides:

1. [Decisions](decisions/README.md): choices made while building, numbered and never rewritten.
2. [Mockups](design/README.md): layout, hierarchy and wording of every screen, Day and Night.
3. [Cache, offline-first and release specification](architecture/cache-offline-release-spec.md).
4. [Pronunciation audio specification](audio/audio-pipeline-spec.md).
5. [Product requirements](product/requirements.md): what Fluent does and the quality bar.

## Map

| Folder | Contents |
| --- | --- |
| [`commandments.md`](commandments.md) | The rules every change follows: reuse, shape, names, structure, security, performance, design, accessibility, tests |
| `decisions/` | Decision records, numbered from 0001 |
| `product/` | Product requirements |
| `design/` | Mockups (Day PDF, 15 screens, sheets, Night study) and the built app rendered in Day and Night |
| `architecture/` | How the code is organised, the cache and release specification, Worker routes |
| `audio/` | Audio specification; how Listen's recordings reach a release ([`listen-recordings.md`](audio/listen-recordings.md)) |
| `catalog/` | The published catalog and how to change it |
| `operations/` | Deploy, invite, release, roll back, test, and how many learners the free plans hold ([`scale.md`](operations/scale.md)) |
| `quality/` | The register of fixed bugs and the tests that keep them fixed; a prompt for an independent review |
| [`backlog.md`](backlog.md) | What is planned, in order |
