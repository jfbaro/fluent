# API and local contracts

Same origin `/api/v1`; JSON unless audio; no learning endpoints. All private routes validate session and active account; admin routes also check role. Unsafe methods require Origin/CSRF. Return structured error `{code,message,requestId,retryAfter?}`; never echo secrets. 400 malformed, 401 unauthenticated, 403 disallowed, 409 conflict/stale, 413 too large, 429 quota/rate, 503 temporarily unavailable. Use bound queries. Max 100 records/page, 16KB submission request, term 160 Unicode characters, meaning 1,000, context 1,000; validate language == en and normalized text server-side. No raw HTML. API responses private/no-store except immutable authorized audio with appropriately scoped caching. No third-party telemetry.

| Method/path | Request/response and behavior |
|---|---|
| POST /auth/request | `{email}` -> generic accepted + challenge ID (including noneligible path indistinguishable to caller); rate-limited; no enumeration. |
| POST /auth/verify | `{challengeId,code}` -> account summary + HttpOnly cookie; single-use atomic. |
| POST /auth/logout | Revoke current session, clear cookie. `/auth/logout-all` revokes all. |
| GET /me | `{id,role,status}`; account status checked. No progress. |
| GET /catalog/snapshot?afterId=&limit=&watermark= | First page establishes change watermark; keyset by immutable sense ID, subsequent pages same watermark; client stages until complete then pulls delta since watermark. Updates during scan are recovered by delta; no destructive deletes (archive tombstones). Return `{items,nextAfterId,watermark}`. |
| GET /catalog/changes?after=&limit= | `{changes,nextCursor,hasMore}` monotonically sequenced; upsert includes current canonical published state, archive tombstone, alias. If cursor expired return `FULL_RESYNC_REQUIRED`. No draft leakage. |
| POST /submissions | `{clientId,requestRevision,language,term,meaning?,contextForEditor?}`; dedupe on owner+client+revision; same payload retry returns same ID, changed payload conflicts; never accepts private notes/progress. Return `{id,status,revision}`. |
| GET /submissions/mine?after=&limit= | Owner only, return private resolution and canonical sense ID/equivalence where applicable; use stable pagination and re-fetch current pending states on launch. |
| POST /submissions/:id/cancel | Owner, `{expectedRevision}`; only pending/under_review; no cancellation after approval. |
| GET /audio/:key | Authorize, verify active approved pointer (or authorized admin preview route); `audio/mpeg` immutable bytes, ETag by hash, range handling or bounded whole-body response tested in Safari. 404 missing. |
| GET /admin/submissions?status=&cursor= | Admin queue, bounded. |
| PATCH /admin/submissions/:id | Admin mark under_review with expected revision; never modify original contributor payload silently. |
| POST /admin/submissions/:id/resolve | `{expectedRevision,decision:publish_new|merge_existing|reject,canonicalSenseId?,equivalent?,editorialFields?,reason?}`; atomic conditional commit with catalog sequence and audit. If rejected reason optional, no shared mutation. |
| POST/PATCH /admin/entries and /admin/senses/:id | Create draft / edit with expected revision; explicit publish operation after gate; material change creates new sense; archive not physical delete. |
| GET/POST/PATCH /admin/users | Allowlist management, email verification status, role/revoke; cannot disable last admin. |
| GET /admin/audio/jobs?status=&cursor= | Missing/stale slots, manifest jobs; create jobs using expected slot revision and approved synthesis profile. |
| PUT /admin/audio/jobs/:id/file | MP3 raw bytes <=250KB, hash and slot revision headers; validates current text hash/profile and bytes. Idempotent same hash, conflict different bytes; status uploaded, not active. |
| POST /admin/audio/jobs/:id/approve | Expected job+slot revision, listening confirmation; activate pointer + change event; previous blob kept until safe cleanup. |
| GET /admin/export/* | Bounded metadata/audio export; local client builds package; no review data exists. |

## Approval transaction

Verify current submission revision, pending status, admin role, and canonical uniqueness. D1 batches are transactional, but a conditional UPDATE that changes zero rows is not automatically an error: explicitly enforce the compare-and-set precondition inside the atomic operation (e.g. guarded writes + constraint-triggered abort on stale revision); integration-test with two concurrent administrators. Do not publish entry on a failed resolution. Same rules for last-admin revocation and OTP consumption. Do not assume multi-D1 atomicity.

## Catalog identity and local DB

Published item wire shape: `entryId,senseId,language,term,example,category,priority,register?,sources[],revision,pronunciationSlots[]` (language fixed to en; localized fields supplied by locale packs; legacy PT columns import-only). A slot contains `id,kind,locale,spokenText,ipa?,decision,revision,assetKey?,bytes?`. Never include raw BLOBs in catalog pages. Keep aliases and tombstones. Use stable sense ID not term string as review key.

Local stores (each has accountId as key prefix): `catalog`, `catalogMeta`, `personalItems`, `submissionOutbox`, `submissionResolutions`, `aliases`, `cards`, `reviewEvents`, `sessions`, `settings`, `notes`, `backupMeta`. Review card key `[accountId,senseId,direction]`, event key `[accountId,eventId]`; indexes on due date, sense, status. Local session here means a resumable daily plan/queue, not auth cookie. Sole scheduled direction is English recall; legacy field retained for compatibility. A local capture has `clientId,requestRevision,term,meaning?,contextForEditor?,privateNote?,shareChoice,state,serverId?,localSenseId,revision`. Only explicitly shared fields are serialized. Approval moves state with semantic equivalence check; keep all immutable history, archive conflicts rather than guessing. Use one IDB transaction per rating / approval reconciliation. No network middleware may serialize local DB or progress store.

## Audio manifest v2

Export `{schemaVersion:2,batchId,profile:{engine,modelVersion,voiceByLocale,format,bitrate,normalization},jobs:[{jobId,slotId,slotRevision,senseId,kind,locale,spokenText,textSha256,filename}]}`. Job IDs stable for slot + revision + profile; filename exactly `jobId.mp3`. Hash UTF-8 text bytes, not display spelling normalized by client. Results `{schemaVersion:2,batchId,profile,results:[{jobId,slotId,slotRevision,textSha256,filename,sha256,bytes,durationMs,voice,engine,license}],failures:[{jobId,error}]}` + `audio/<filename>`. Reject unknown paths, duplicate jobs, excessive decompressed size, invalid UTF-8/JSON, hash mismatches or stale slots. Production generator should validate profile version, write results atomically, use resumable cache; bundled v1 pilot is not this contract. Browser uploads each clip independently, not ZIP. Listening approval is explicit; no auto-activation from ZIP. Limit initial batch 100 jobs, adjustable after measured CPU/memory. Manifest import must support partial success and retry failed clips only.

**v5.2:** The normative `LOCALIZATION-AND-APPEARANCE.md` extends these requirements. Locale-specific contracts and acceptance gates take precedence over PT-only examples.
