# Phase 1 — Application Sync Readiness (V98 → V99)

**Status:** engineering review only; no production writes performed  
**Working branch:** `v99-neon-phase1-preview`  
**Baseline:** `v98-application-redesign-preview`  
**Reviewed:** 2026-12-11  
**Production project:** Supabase project `yskgbuytmmwhpdgdvgzz` (read-only inspection)

## Decision

Do not enable application writes from the browser yet. Do not deploy an Edge Function, apply a migration, change RLS, or write/delete production records as part of this phase.

The existing server transport and database are close to supporting applications, but the client allowlist, sync ledger constraint, and personal-data handling are not aligned.

## Verified findings

1. The deployed `v70-sync` Edge Function is active at version 7.
2. Its server-side `TABLES.application` mapping already targets `public.v67_applications`.
   - Insert allowlist: `legacy_id`, `application_no`, `applicant_member_id`, `applicant_data`, `tambon_id`, `status`, `submitted_at`, `decision_note`.
   - Update allowlist: `applicant_data`, `tambon_id`, `status`, `submitted_at`, `decided_at`, `decision_note`.
   - Permanent delete is disabled.
4. The deployed function validates the actor against an active `v67_profiles` row and uses the caller's JWT for the actual table write, so the table's RLS remains in force.
5. The current `v70_sync_operations_entity_type_check` constraint permits only `member`, `payment`, `expense`, `claim`, `member_fund`, `beneficiary`, and `donation`. It does not permit `application`.
6. The V98 browser-side `v70SyncRequest` allowlist also omits `application`. The adapter `V67Adapter` is currently read-only; the form's `saveApp` flow still writes to the existing in-memory/local state path.
7. RLS policies exist on `v67_applications`:
   - INSERT requires `applications.create` and either the admin role or a matching `tambon_id`.
   - UPDATE requires `applications.update` and either the admin role or a matching `tambon_id`.
   - SELECT is role/permission and tambon scoped.
8. The application row stores `applicant_data` as JSONB. The current Edge Function allowlist permits this entire object and does not deeply filter its nested fields.\n9. **Additional browser-read exposure found:** `V67Adapter.load()` includes `applicant_data` in the `v67_applications` PostgREST projection and maps the full JSONB value into `apps[].data`. This contradicts the nearby comment claiming that application applicant data is excluded. RLS scopes which rows a user can read, but does not redact individual JSONB keys. This is a separate read-path privacy blocker, even while application writes remain disabled.

## Why application sync remains disabled

The local application object may include full national ID numbers, date of birth, phone/address, health information, beneficiary information, document data URLs, and signature data. Passing the complete object into `applicant_data` would risk copying unnecessary sensitive data into the central database and sync ledger workflow.

The browser must not be trusted to perform the only privacy filter. The current browser read path also needs a server-side or database-side filtered projection before application records are loaded. Do not simply remove `applicant_data` from the projection without implementing a safe replacement: that would make existing remote application records appear empty in the UI. Before enabling reads or writes, define a server-enforced data contract that:
- separates ordinary application metadata from sensitive fields;
- excludes document/image data URLs and signature payloads from JSONB;
- does not store full ID-card numbers when last-four or another minimum identifier is sufficient;
- protects any required sensitive fields with server-side encryption and a managed key, with a documented read/decrypt path and rotation plan;
- validates the allowed nested keys, types, sizes, and status transitions on the server;
- resolves the form's tambon and fund identifiers to actual database UUIDs rather than sending display labels.

## Proposed schema change — NOT APPLIED

After a safe test environment is available and the current constraint is re-read there, the minimal ledger change is to add `application` to the existing entity type CHECK constraint. The following is a review proposal only; it has **not** been executed:

```sql
alter table public.v70_sync_operations
  drop constraint if exists v70_sync_operations_entity_type_check;

alter table public.v70_sync_operations
  add constraint v70_sync_operations_entity_type_check
  check (
    entity_type = any (
      array[
        'member',
        'payment',
        'expense',
        'claim',
        'member_fund',
        'beneficiary',
        'donation',
        'application'
      ]::text[]
    )
  ) not valid;

alter table public.v70_sync_operations
  validate constraint v70_sync_operations_entity_type_check;
```

Do not run this proposal against Production as part of this review. The constraint must be checked again at execution time to avoid replacing an unexpectedly changed definition.

## V99 filtered read implementation added (not deployed)\n\nA read-only Edge Function source now exists at `supabase/functions/v67-application-read/index.ts`. It authenticates the caller's JWT, queries `v67_applications` through a Supabase client carrying that same JWT and the public key (no service-role key), and therefore relies on the existing table RLS for row access. It returns only the application columns needed by the adapter and a strict allowlist of known `applicant_data` fields. Unknown top-level and nested keys are omitted; beneficiary and fee objects are separately allowlisted; string lengths and collection sizes are bounded. Document/signature payload keys and arbitrary JSON properties are not returned.\n\nThe V99 browser adapter now calls this endpoint instead of selecting `applicant_data` directly from PostgREST. Count-only diagnostics request `select=id`, not `select=*`. The existing local save path and disabled cloud write path are unchanged.\n\n**ID-card field access:** the read function now checks the caller's active `v67_profiles` row using the caller JWT. Full applicant and beneficiary ID-card numbers are returned by default only for `admin` and `registrar`; other roles receive a masked value plus a server-computed checksum-valid flag. The profile override key `applications.idcard.read` can explicitly grant or deny the field. The UI's existing role/permission editor does not yet expose this new field-level override, so the default role rule is the only supported configuration path in the current preview. Masked applications remain reviewable, but edits/submissions are blocked when the full ID is unavailable. Duplicate checking continues to use the full value for admin/registrar workflows; it is not replaced by a last-four comparison.

**Important limitations:** this Edge Function source has not been deployed. Until deployment is explicitly approved, the new cloud application-read path will not be available in a live environment. This change is preview code only and does not alter existing Production behavior.\n\n## Required implementation sequence

1. Define and review the application JSON data contract, including field-level privacy classification.
2. Add server-side validation/redaction/encryption for the agreed contract; do not accept arbitrary nested `applicant_data`.
3. Add the ledger CHECK change in an isolated test database and verify migration rollback/recovery.
4. Test insert, update, duplicate-operation replay, and failure recovery using synthetic records only.
5. Test RLS with at least two non-admin users assigned to different tambons; verify cross-tambon insert/read/update is denied.
6. Resolve `tambon_id`, `applicant_member_id`, and fund relationships using database UUIDs and stable legacy identifiers.
7. Implement a dedicated application mapper and read-back reconciliation; preserve the existing local workflow until cloud persistence is confirmed.
8. Test draft, submit, edit, returned, approved, rejected, and add-fund application flows. Confirm permanent delete remains unavailable.
9. Only after explicit approval, schedule the production migration and function rollout with a backup and rollback plan.

## Acceptance checklist

- [ ] Server rejects unknown top-level and nested application fields.
- [ ] Full ID-card number, health details, document bytes/data URLs, and signature bytes are not written as plaintext JSONB.
- [ ] Required sensitive fields are encrypted server-side and can be read only through an authorized path.
- [ ] Operation replay with the same key and same payload does not create a duplicate.
- [ ] Reusing an operation key with a different payload returns a conflict.
- [ ] Cross-tambon access is denied by RLS.
- [ ] Draft and submitted status mappings are consistent between local UI and database.
- [ ] Application updates do not overwrite fields omitted from a partial update.
- [ ] No application write is enabled before all tests pass.


## V99 duplicate-check readiness review — 2026-12-11

A further read-only review of the live Production catalog and policies found that a globally correct duplicate check cannot yet be claimed:

- `v67_members` contains `id_card_ciphertext`, `id_card_hash` (unique), and `id_card_last4`. The exact hash derivation, key custody, and encryption/decryption contract were not found in database function or trigger source. Do not substitute plain SHA-256 for a national ID: the identifier has a small, enumerable input space and an unkeyed digest is vulnerable to offline guessing.
- `v67_member_funds` is the normalized member-to-fund relation.
- `v67_applications.applicant_data` is JSONB and currently contains the applicant ID value in the application payload. There is no separate application identity-hash column in the inspected schema.
- The existing browser checks in `screen()` and `validate()` compare only records currently loaded into `S.members` and `S.apps`. These are useful UI checks, not an authoritative cross-device/server check.
- Application RLS allows admin, executive, and auditor to read across tambons; other application readers are tambon-scoped. The registrar role has application read/create/update permission, but its SELECT policy remains tambon-scoped. Therefore a registrar's browser cannot guarantee detection of a duplicate in another tambon.
- The V99 filtered read endpoint masks IDs for non-authorized roles. Masked IDs are intentionally excluded from exact local duplicate comparisons; they cannot be used to infer exact matches.

### Required design before duplicate enforcement

1. Confirm the existing `id_card_hash` derivation and encryption key management from the original implementation/configuration. Never log the raw ID, hash input, ciphertext, or full response.
2. Define a server-only keyed identity fingerprint contract (prefer HMAC-SHA-256 with a managed secret and documented rotation/versioning); do not use an unkeyed hash of the 13-digit ID.
3. Apply the same fingerprint contract to both member identities and application identities. Existing application JSONB must be migrated or indexed through a reviewed server-side path before global exact matching can be guaranteed.
4. Resolve active fund memberships through `v67_member_funds`; block only when the applicant already has the same fund, and return a warning (not a block) when the identity is associated with a different fund.
5. Expose only a minimal result such as `same_fund_conflicts` and `other_fund_matches`, plus non-sensitive application/member references permitted to the operator. Never return another person's ID, hash, ciphertext, DOB, or contact details.
6. Enforce the duplicate-check permission on the server. The function must not trust a role, permission, ID, fund list, or tambon claim supplied by the browser.
7. Add isolated-database tests for all seven roles, all four tambons, concurrent submissions, same-fund duplicates, cross-fund warnings, withdrawn/rejected/archived records, and replay/idempotency.

### Rollout gate

Until the fingerprint contract and an isolated database test environment are available, keep application cloud writes disabled. The current V99 duplicate checks are advisory/local only and must not be represented as a global duplicate guarantee. No Production schema, function, RLS policy, or data was changed during this review.


## Identity cryptography forensic review — 2026-12-11

A read-only inspection of the live Production catalog, triggers, and currently active `v70-sync` source established the following:

- `v67_members.id_card_hash` and `id_card_ciphertext` are nullable columns with no column defaults. The inspected member/application triggers only update timestamps and append audit events; no trigger encrypts an ID or populates the identity hash.
- No public database function source referencing `id_card_hash`, `id_card_ciphertext`, encryption, or digest-based identity matching was found in the inspected catalog.
- The active `v70-sync` member insert/update allowlists accept `id_card_last4` only. They do not accept the full ID, ciphertext, or identity hash.
- The `sha256(stable(...))` function in `v70-sync` hashes the canonicalized sync operation envelope for idempotency/ledger integrity. It is not an identity fingerprint and must not be reused as one.
- The `v67_audit_row` trigger uses SHA-256 for an audit event-chain digest over event metadata. It is also unrelated to identity matching.
- Current browser mapping deliberately sets member `idc:''` and exposes only `id_card_last4`; it therefore cannot perform exact member-ID matching from the cloud member table.

### Consequence

The existence of `id_card_hash` in the schema is not evidence that existing rows are populated or that a stable derivation contract exists. Do not implement an application duplicate check by comparing the applicant's raw ID with this column, by using last-four digits, or by guessing the hash algorithm. A migration and server-side identity fingerprint design must be separately reviewed, with secret management, backfill, collision/error handling, and transactional enforcement specified before any Production change.

## Change log

- This document only was added to the preview branch.
- No Supabase schema, Edge Function, RLS policy, Production record, or Production deployment was changed.


## V99 preview privacy hardening — 2026-12-12

The filtered application-read Edge Function source now applies a separate field-level gate to health answers:

- Permission override: `applications.health.read` in the active `v67_profiles.permission_overrides` object.
- Default: only `admin` may read health answers; every other role receives the application without the `health` property.
- An explicit boolean override grants or denies health access independently of `applications.idcard.read`. The default is least-privilege because health answers are more sensitive than ordinary application identifiers.
- The regression script now asserts that health data is omitted when this permission is false and that the permission is passed into the server-side sanitizer.

This is source-only preview work. The Edge Function has **not** been deployed, so Production behavior is unchanged. The UI permission editor does not yet expose this override; until it does, only the default role rule and direct profile override configuration are supported. Static source assertions were added but have not yet been executed in a CI/runtime environment. No database, RLS, Auth setting, or business record was changed.


## V99.2 staff account editor — health permission control

The staff account editor now exposes `applications.health.read` as a separate per-account override with three states: inherit, allow, and deny. It is submitted through the existing `v67-user-admin` path for storage in `v67_profiles.permission_overrides`; the application-read Edge Function independently enforces the same key when filtering the health field. Inherit defaults to admin-only; other roles require an explicit allow. This control is not part of the legacy role matrix and does not change RLS or grant row-level application access.

The regression source asserts that the editor renders the dedicated permission and includes it in the update payload. This remains preview-only. No profile records were changed and the Edge Function remains undeployed. Static assertions have been added but have not yet been executed by a CI runner.


## V99.3 health permission persistence audit — 2026-12-12

A read-only comparison of the deployed `v67-user-admin` Edge Function with the Preview account editor found a persistence defect: the editor submitted `applications.health.read`, but the deployed function's `PERMISSIONS` allowlist did not include that key. Its `cleanOverrides()` therefore silently discarded the override before writing `v67_profiles.permission_overrides`.

The Preview branch now includes a tracked source copy at `supabase/functions/v67-user-admin/index.ts` with `applications.health.read` added to the allowlist, plus a regression assertion for this contract. This is a source fix only; the deployed function remains unchanged until separately reviewed and explicitly approved for deployment.

The filtered application-read function now defaults health visibility to admin-only, with explicit per-account allow/deny taking precedence. Until the corrected admin function is deployed, the Preview editor's health permission selection cannot be assumed to persist through the live admin endpoint. Do not rely on this control operationally yet.
