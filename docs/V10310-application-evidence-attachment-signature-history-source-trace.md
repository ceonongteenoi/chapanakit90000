# V103.10 — Application Evidence, Attachment, Signature, and History Source Trace

Status: repository/source trace and documentation only. This is not a Production data inventory or a migration authorization.

Baseline: `main` at `6e4c34292fd606821857a7b3982891c6caeef0de`.
Related prior source audits: V101.66, V101.67, V101.81–V101.88, V100.95.
Related application privacy contract: V103.09 exists on its own planning branch and was not found in the repository's default-branch history at the time this document was prepared.

## Executive finding

Application evidence is not one homogeneous storage path. The reviewed source distinguishes at least:

1. Intake identity-card image: wizard state `W.card`, created by `wizFile`.
2. Application attachments: wizard state `W.docs`, created by `wizDocFile`, with up to five entries and per-file metadata.
3. Large legacy file payloads: content-addressed legacy KV blob references, potentially stored as private Storage objects under `docs/b/<hash>`.
4. Normalized document metadata: `public.v67_documents`, with one parent among member, application, or claim; the reviewed application UI does not contain a direct metadata CRUD path for it.
5. Payment proof: legacy payment object property `p.proof`; it is not an application attachment and the current normalized document parent model has no `payment_id`.

The current normalized application adapter maps `applicant_data` into application data but initializes `card`, `docs`, `sig`, `screen`, `versions`, and `timeline` as empty/default values. This adapter mapping alone does not prove that evidence is absent; it shows that these evidence/history fields are not reconstructed by that particular projection.

## Evidence trace matrix

| Evidence/data type | Reviewed source path | Normalized metadata relationship | What is established | What remains unknown |
|---|---|---|---|---|
| Intake ID-card image | `wizFile` → `W.card` | No direct `v67_documents` row creation found in reviewed UI | Separate wizard image flow; later application/member workflow owns the data | Exact durable parent, persistence point, whether bytes are embedded in application payload or externalized, retention/versioning |
| Application attachments | `wizDocFile` → `W.docs[]` | Candidate parent is `application_id`, but no direct UI metadata CRUD found | Each entry carries `id`, `kind`, `name`, `type`, `size`, `dataUrl`, `at`; maximum five | Exact durable save/restore path for each attachment; whether all historical records still carry data URLs or blob references |
| Large legacy payload | `tok()`, `BLK`, `sbPush()`, `sbUpload()`, `blobIn()`, `sbDownload()` | Not a normalized document row | Large data URLs can be replaced by `@@b:<hash>` references; legacy object key becomes `docs/b/<hash>`; signed download is short-lived (120 seconds) | Which current/historical application payloads reference each object; complete historical key formats and external writers |
| Normalized document metadata | `public.v67_documents` schema and RLS migrations | Exactly one of `member_id`, `application_id`, `claim_id` | Metadata includes bucket/path/type/MIME/size/uploader/time; separate from legacy blob namespace | Whether any current application attachments have been backfilled; full end-to-end writer/reader coverage |
| Applicant signature | Adapter default `sig:{applicant:null,officer:null,at:null}` | No confirmed signature-specific document or table mapping | The reviewed adapter does not hydrate signature values | Whether signature is in legacy payload, another table, image/object, audit record, or not persisted |
| Officer screening/signature | Adapter default `screen:null`, `sig.officer:null` | No confirmed normalized relationship | No reconstruction in the reviewed adapter | Exact storage, workflow, actor identity, timestamps, version history |
| Application timeline | Adapter default `timeline:[]` | No confirmed normalized history relation in reviewed adapter | This projection does not populate timeline | Whether a separate audit/event table, legacy state, or another service is authoritative |
| Application versions | Adapter default `versions:[]` | No confirmed normalized version relation in reviewed adapter | This projection does not populate versions | Whether snapshots/version records exist elsewhere and how they are retained |
| Payment proof (not application evidence) | `pProof` / `pfLate` → legacy `p.proof` | No `payment_id` parent in current `v67_documents` | Separate payment evidence flow; must not be attached to an application/member document as a workaround | Complete legacy proof inventory and a future payment-bound normalized relation |

## Legacy KV and Storage behavior

Source audits describe the legacy blob mechanism as follows:

- Data URLs above the tokenization threshold can be externalized to a content-addressed token such as `b:<hash>`.
- Serialized legacy KV state carries an `@@b:<hash>` reference.
- The old uploader maps the token to `docs/b/<hash>` and uses upsert.
- The reader resolves the reference through a short-lived signed URL; a legacy KV fallback may be attempted when Storage download fails.
- The current source has a final guard that disables legacy KV synchronization/writes and blocks the legacy Admin enable action. The old upload helper remaining in source must not be described as an active, reachable Production upload path.
- The Admin read-only legacy KV fallback may still be used when normalized member/application data is empty.

This is a description of code paths and prior audit evidence, not proof that every historical attachment is present, readable, or mapped to a specific application today.

## Security boundary findings carried forward

1. The private `docs` bucket's previously audited Storage policies were role/bucket scoped and did not bind object paths to a parent application/member/claim record.
2. `v67_documents` table RLS and `storage.objects` policies are separate controls; document metadata RLS does not automatically protect object bytes.
3. Legacy `b/<hash>` objects are content-addressed and do not encode application/member/claim ownership. A direct metadata join cannot safely infer ownership for them.
4. A prior read-only aggregate audit reported one object in the Production `docs` bucket and zero `v67_documents` rows at that audit time. No path or content was read, and the object purpose remains unknown. This historical aggregate must not be treated as a current count or as evidence that the object is orphaned.
5. Existing synthetic Storage tests use mocks. They do not establish live Storage RLS/JWT behavior, actual signed URL expiry, or compatibility with Production objects.
6. The application source's broad `applicant_data` projection remains a separate privacy concern. Evidence-path work must not widen that projection.

## Required canonical model for future implementation

Do not implement a migration in this phase. The following contract is required before implementation:

- Preserve original application rows, IDs, application numbers, submitted/decision timestamps, decisions, and original form content.
- Treat each evidence item as a separately authorized resource with immutable identity, parent application ID, evidence category, original filename, MIME, byte size, checksum, uploader, creation time, and lifecycle state.
- Store bytes privately. Use a server-authorized upload reservation bound to the application and evidence metadata; never trust a client-supplied Storage path.
- Recheck actor capability, exact application/fund scope, parent lifecycle, and object/metadata binding on read, replace, quarantine, restore, and delete.
- Prefer immutable replacement/version records over overwriting the only copy. Retain prior versions and audit actor/reason.
- Keep intake card image, application attachments, applicant signature, officer signature/screening, and payment proof as distinct evidence categories and lifecycle paths.
- Do not invent missing signatures, timelines, versions, or attachments when a source cannot be resolved.
- Do not expose permanent/public object URLs. Preserve private access and short-lived signed downloads.
- Admin cross-scope access must be reasoned and audited; non-Admin access requires capability plus exact parent/fund assignment, not tambon equality alone.
- Legacy records with unknown/null parent scope remain Admin-only until reconciled. Never guess a parent from a hash, filename, or UI label.

## P0 investigation backlog

1. Trace every assignment of `W.card` and `W.docs` through wizard completion, `saveApp()`, application submission, member creation, legacy state serialization, and normalized adapter hydration.
2. Identify exact data URL/blob token persistence for draft and submitted applications, including backup/export/restore compatibility.
3. Search all migrations for document table constraints, indexes, RLS policies, Storage bucket policies, and any application evidence backfill.
4. Identify every deployed/checked-in script and service that can read/write `v67_documents` or bucket `docs`; do not infer completeness from `index.html` alone.
5. Trace signature, screening, timeline, and version sources separately. If no source is found, mark each unresolved rather than creating substitute fields.
6. Build synthetic fixture cases for: no attachment, one/multiple attachments, card image only, PDF, image, missing blob, failed signed URL, stale metadata, wrong parent, cross-tambon access, and historical legacy reference.
7. Run real Storage/PostgREST/JWT integration tests only in an approved disposable Supabase environment. No Production object path/content inspection is included in this task.
8. Reconcile V103.09 branch status before any later combined implementation; do not assume its document is on main.

## Release gates

- Keep Production staff login Admin-only until role-specific loaders, minimized DTOs, evidence authorization, and negative runtime tests are complete and approved.
- No normalized evidence migration until a complete legacy-to-parent crosswalk and backup/rollback plan are reviewed.
- No Storage policy, bucket restriction, SQL/RLS, Edge Function, Auth, secret, or data change without separate explicit approval.
- No Preview, Deploy, or Merge is authorized by this document.

## Explicit non-actions in V103.10

- No live Supabase query or Production data read.
- No Storage object names, paths, or contents read.
- No application/member/payment records read or changed.
- No schema, migration, RLS, bucket policy, Storage object, Auth, secret, Edge Function, or runtime code changed.
- No Vercel Preview or deployment created.
- No PR created and no Merge performed.
