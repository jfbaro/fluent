# Independent design review — resolution record

Based on the Fable assessment supplied by the owner (December 10, 2026). This is a decision record, not another normative spec. “Reference” means the interactive non-production HTML.

| Finding | v7 response | Remaining |
|---|---|---|
| C1 moving ratings/nav | Fixed viewport grid and scrollable content; stable headword anchor. Rail on desktop/short landscape. | Physical Safari/Android, actual non-overlay scrollbars and system text settings. |
| C2 unintended grades | 200 ms pointer/generic activation guard, repeat-free explicit keyboard shortcuts, empty completion action slot. | Real IndexedDB atomic CAS, multi-tab, actual touch and assistive-tech input. |
| C3 conflicting design docs | Replaced master UX/FSRS sections; old experience contract is a pointer, archived mockups removed, token source generates HTML. Supporting protocols retained. | Independent re-review; production components from canonical tokens. |
| C4 daily count | Frozen planned distinct-card IDs, internal cap 100, due-first, undo-aware; separate caught up now, plan done with backlog, done today. | Reference only has sample sequence/complete; real scheduler and daily-plan fixtures still needed. |
| C5 workload | 90% target, 10 new/day, 365-day default ceiling, 30-day option retained. | Validate actual FSRS behavior and forecast load; no guaranteed retention prediction. |
| C6 durability | Local backups, monthly quiet reminder, restore on empty profile, install note, persistent storage request. | Reference simple export/import only; production integrity, account binding, 20k-event fixture, device-loss restore. |
| I1 rating wording | Keep Again/Good/Easy semantics; shorter localized outcome labels, fixed-position teaching captions initially (hide visual captions at extreme text scaling, keep accessible names). | Native-speaker review and actual device accessibility. |
| I2 resume | Cold/reference startup question; 2-min background resets face; short visits retain state. | Browser lifecycle and app-kill tests. |
| I3 typography | Left-axis headword and answer, regular sense, full contrast italic example, restrained spacing. | Owner can compare centered headword on phone. |
| I4 Progress | Preserve owner's Today / 7 / 30 days. Current knowledge outside selector; neutral distribution detail; sample counts and plain empty states. | Actual FSRS R, historic snapshots, Anki parity fixtures; synthetic populated reference only. |
| I5 capture | Separate Add action within thumb reach, top sheet, one term, Return save, duplicates and remembered private choice. | Real mobile keyboard, submissions and offline outbox. |
| I6 audio | No visible dead speaker/UK flag; reserved slot; actual controls when reviewed clips available. | Audio Studio generation/listening pilot and production playback. |
| I7 accessibility | rem, platform text-size where supported, larger text option, contrast and reduced motion. | VoiceOver/TalkBack, actual OS text size, keyboard focus and WCAG audit. |
| I8 platform | History, back, undo shortcuts, desktop rail; controls bounded to 360px. | Desktop library split and native back/installed PWA validation. |
| I9 pause | Stop/Resume in expression details; preserve history. | Actual scheduler/retrievability integration. |
| I10 settings | Grouped appearance, swatches, language overrides, pronunciation, learning advanced and backup/account. | Full data controls, production deployment status and text-size testing. |

## Deliberate choices versus Fable

- Preserve independent manual interface/explanation locale overrides, English fallback, and selectable reporting periods (owner requirements).
- Add remains a separate action, not a fourth navigation destination. No favorites or streak/milestone machinery. No additional scheduled direction or scored practice mode. Unscored Library browsing remains available.
- Keep all-four-language review before shared publication, despite Fable’s suggestion to relax it.
- Keep 30 days as an optional interval, not the default. Set default cap 365 days and 10 new per day; actual workload depends on FSRS. Cap of 100 planned distinct cards is a proposed internal backlog finish line, not a daily target. These numerical choices should be reviewed on real use.
- Use quiet tonal buttons in both themes, exact token values from one source, animations 80/150/120/200/200ms; no ornamental visual effects. The guard is error prevention rather than animation gating.
- Current reference is not Apple-approved, production-ready or a full implementation. The genuine release gate is physical installed-PWA use and independent review, not a screenshot score.
