# V101.86 — Legacy attachment flow to normalized document mapping audit

Status: source-only inventory. No attachment migration, normalized metadata writer, policy, or Production data change.

## Source reviewed

- `index.html` on main, 885,779 characters at review.
- `docs/V10167-storage-file-flow-compatibility-inventory.md`
- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`
- `supabase/migrations/20261201023034_v70_scope_member_requests_and_document_uploads.sql`

## Current application attachment flows

| Existing UI flow | Current source behavior | Current business parent | Can map directly to current `v67_documents`? |
|---|---|---|---|
| Member intake card image (`wizFile`) | Stores image in wizard state as `W.card`; later application/member workflow owns the data | Intake/member candidate, but source does not create a normalized document metadata row | Not yet. Need a stable member/application ID and explicit lifecycle point |
| Application attachments (`wizDocFile`) | Adds `{id, kind, name, type, size, dataUrl, at}` to `W.docs`; up to five per application | Application draft/submission | Candidate for `application_id`, only after durable application ID exists and file upload/metadata write are atomic |
| Payment proof at payment creation (`pProof`) | Reads through `proofRead`; attaches object as `p.proof` to payment records in legacy state | Payment / receipt | No. `v67_documents` has no `payment_id` parent column |
| Late payment proof (`pfLate`) | Sets `p.proof` on existing payment record in legacy state | Payment / receipt | No. Same missing `payment_id` parent |
| Claim evidence | No corresponding current file input / normalized write path identified in reviewed index source | Claim | Not established. Do not infer a claim attachment flow from the existence of `claim_id` |

The existing `wizDocFile` uses a UI `kind` value (default `other`), but the reviewed source does not establish a complete canonical `document_type` catalogue or a validated mapping to the normalized table.

## Critical separation: legacy Storage versus normalized metadata

The existing application file path is content-addressed legacy KV blob storage:

- Large data URLs are externalized to `docs/b/<hash>`.
- `sbUpload()` and `sbDownload()` operate on those legacy blob paths.
- The reviewed application source does not contain a normalized `v67_documents` insert/select workflow. The two `v67_documents` occurrences in `index.html` are Admin Intelligence Center table-name/count labels, not document metadata CRUD.
- The existing legacy path is not a UUID-based `storage_path` parent mapping and cannot be assumed to be normalized metadata.

## Mapping constraints

1. **Application attachment** is the only reviewed flow that naturally aligns with an existing normalized parent column without changing the schema. It still requires a durable application ID, canonical type mapping, scoped metadata insert, and a coordinated upload/rollback lifecycle.
2. **Member intake card image** may be associated with a member or application only after the business record and its ID are established. Do not guess the parent from wizard state.
3. **Payment proof** cannot be represented truthfully by the current three-parent constraint because there is no payment parent. Do not misclassify a payment proof as a member or claim document. If normalized payment-proof storage is required, it needs an explicit schema/API design decision, migration and lifecycle policy.
4. **Claim evidence** must remain unsupported until a real UI workflow and its data ownership are established.
5. Preserve legacy KV reads and writes until every existing consumer is inventoried and a migration/rollback strategy is proven.
6. Never write file bytes, ID-card images, personal data, or synthetic examples into Production for this audit.

## Next implementation gates

Before any normalized writer is introduced:
- Define the canonical document-type enum/catalogue and UI-kind mapping.
- Confirm the exact durable parent ID and when it becomes available for each flow.
- Decide whether payment proof requires a fourth parent type or a dedicated payment-proof table/command.
- Define metadata and object read/write scopes per role, tambon, fund and parent.
- Test upload → metadata insert → download → replacement/retention/deletion with disposable Supabase users and files, including failures and rollback.
- Keep legacy and normalized storage namespaces separate unless an explicit migration maps each legacy blob to verified metadata.

## Safety boundary

No SQL, RLS, Storage policy, bucket setting, Edge Function, Auth setting, secret, Storage object, Production data, or application code was changed. No Vercel Preview or deployment was run. Static tests verify source shape only and do not prove runtime authorization.
