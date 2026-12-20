# RLS & Edge Functions — Read-only Security Audit

Status: **Read-only audit of current Supabase metadata, RLS policies and deployed Edge Function source. No production changes made.**
Date: 2026-12-20
Project: `yskgbuytmmwhpdgdvgzz`
Repository branch for this report: `rebuild/parallel-v1-blueprint`

## 1. Scope and verification boundary

Inspected current deployed function metadata/source for `v70-sync`, `member-portal`, `v67-user-admin`, `staff-admin`, and `admin-users`; queried `pg_policies`, `information_schema.role_table_grants`, table RLS flags, selected function definitions/privileges, and Storage bucket metadata. Queried Supabase security/performance advisors and current Supabase documentation for Edge Function authentication.

- No member-level business rows, national-ID values, PINs, tokens, secrets, or document contents were queried.
- SQL was read-only metadata inspection only.
- No policy, grant, function, table, bucket, secret, Auth account, or business record was changed.
- No runtime impersonation or negative authorization tests were run. Policy text inspection is not proof of runtime behavior.
- The only Storage bucket observed is private bucket `docs`; bucket-level MIME and file-size restrictions are unset.
- Public schema tables inspected all have RLS enabled; only `kv` was observed with FORCE RLS. RLS enabled is not the same as a verified access model.

## 2. Executive findings

| Priority | Finding | Evidence | Required disposition |
|---|---|---|---|
| P0 | Storage object policies are role-and-bucket based, not bound to the related `v67_documents` row and its member/application/claim scope | `storage.objects` policies for `docs` check only bucket ID and `app_role()` | Do not connect Rebuild document workflows until object-to-metadata authorization is implemented and tested |
| P0 | Generic sync API permits application workflow status and decision-related fields through ordinary insert/update payloads; no dedicated state-machine/approval command is enforced in this function | `v70-sync` allowlist includes application `status`, `submitted_at`, `decided_at`, `decision_note`; application UPDATE RLS permits Admin or scoped users with `applications.update` | Remove workflow transition fields from generic sync; route through dedicated server command with authority, separation-of-duties, evidence, state/version and audit checks |
| P0 | Generic sync also lets caller set expense and claim workflow statuses, with server-side attribution but no complete approval/payout separation | Expense update allowlist includes `status`; claim update includes `claim_status`; handler stamps approver/payer IDs based on submitted status | Dedicated transition commands; independent approval and payout controls; no direct generic status mutation |
| P0 | Existing RLS permits hard deletion of financial/configuration records by some roles | `v67_expenses` DELETE allows Admin or scoped Treasurer with `expenses.update`; `v67_funds` DELETE allows Admin or scoped Treasurer with `funds.update`; `v70_donations` DELETE allows Admin | Reconcile with immutable financial history; remove routine delete paths or require controlled archival/reversal command |
| P1 | `v67-user-admin` uses profile authority but Auth/profile/audit actions are multiple requests; audit insert errors are not checked | Function creates/updates Auth and profile then inserts audit without checking result; disable/ban/sign-out also separate | Replace with transaction/outbox or durable recovery; audit failure must not be silently ignored |
| P1 | Two older Admin endpoints still authorize from Auth `app_metadata`, not `v67_profiles` | `staff-admin` and `admin-users` inspect `app_metadata.app_role/app_active`; `admin-users` has `verify_jwt=false` but validates bearer using `auth.getUser` in handler | Inventory callers; migrate to one authority source, then retire legacy functions deliberately |
| P1 | `v70-sync` reads and returns broad member PII in its member response projection | Selected fields include DOB, phone, address and notes; role RLS does not minimize columns | Replace with purpose-specific minimal DTOs; do not reuse the response projection in Rebuild |
| P1 | Member PIN lockout is per-member counter updated with separate read/write requests; no IP/device/global rate-limit evidence in source reviewed | Five failed attempts -> 15-minute lock; counter updates are not atomic | Add atomic rate-limit/lockout primitive, edge/global throttling and monitoring; test concurrent failures |
| P1 | Private Storage bucket has no configured MIME allowlist or maximum object size | `storage.buckets` metadata: `allowed_mime_types = NULL`, `file_size_limit = NULL` | Set reviewed MIME/size limits and malware/quarantine/retention controls before uploads |
| P2 | Wildcard CORS is present across all five inspected functions | Each source sets `Access-Control-Allow-Origin: *` | Restrict browser origins where practical; CORS is not authentication and must not replace token/session checks |
| P2 | `v70-sync` advertises delete for member-fund and beneficiary entities although RLS does not grant a general delete path to those callers | `deleteAllowed: true` in code; policy set is stricter (member-fund no DELETE policy; beneficiary Admin-only) | Align allowlist with policy and expose explicit lifecycle commands instead of generic delete |
| P2 | RLS is enabled but not FORCE RLS on 23 of 24 public tables | Metadata shows only `kv.force_rls=true` | Not automatically a vulnerability; document owner/service-role bypass, ensure app roles never use owner credentials, test privileged code paths |

Priority is a release-blocking engineering classification for Rebuild integration, not a claim that an unauthenticated remote attacker can currently exploit the issue.

## 3. RLS findings by domain

### 3.1 General exposure and policy posture

- No direct table grants to `anon` were returned for the public schema in the inspected grant query.
- Authenticated roles do have table privileges; row access therefore depends on RLS and any privileged function/role bypass.
- RLS was enabled on all 24 inspected public tables.
- `kv` alone had FORCE RLS enabled; the other 23 did not. Table owners and service-role access can bypass ordinary RLS unless separately constrained.
- Most application policies target `authenticated` and call private helpers such as `v67_profile_role()`, `v67_has_permission()`, `v67_profile_tambon()` and `v67_profile_member()`. These helpers read the active `v67_profiles` row, which is preferable to trusting browser-supplied role/scope values.
- Policy review is static only. It does not prove every joined row, view, RPC, trigger, Edge Function or Storage request is correctly scoped.

### 3.2 Members and profiles

- Member SELECT policy combines capability with role and tambon/member scope. Member self-read is tied to `v67_profile_member()`.
- Member INSERT/UPDATE policies check `members.create` / `members.update` and Admin or matching tambon.
- Profile SELECT allows self, Admin and Executive; profile UPDATE/INSERT/DELETE is Admin-only.
- Profile DELETE is currently permitted to active Admin at the RLS layer. New Admin API should prefer disable/deactivate and session revocation; do not expose profile hard-delete as a normal operation.
- RLS is row-level only. It does not stop a permitted Registrar/Treasurer query from selecting unnecessary columns if the client is granted table SELECT. Column minimization must happen in a server DTO/view or column-level privilege design.

### 3.3 Applications and approvals

- Application SELECT: Admin globally; Registrar with `applications.read` in own tambon.
- Application INSERT: `applications.create` plus Admin or own tambon.
- Application UPDATE: `applications.update` plus Admin or own tambon.
- No application DELETE policy was observed.
- Application table has no first-class `fund_id` and no same-member/same-fund active-application uniqueness invariant in the reviewed schema snapshot.
- RLS does not enforce the application state machine, cross-fund warning semantics, welfare collection-only rule, original-form field allowlist, or separation between review and final decision.
- Approval-request UPDATE has a distinct decision policy: Admin or assigned approver, pending status, requester cannot decide own request. Preserve this path for independent approval rather than letting generic sync mutate application decision state.

### 3.4 Payments, donations, claims and expenses

- Payment INSERT checks payment capability and member/fund/tambon relationship. Payment UPDATE is Admin or scoped Treasurer with `payments.update`. No general payment DELETE policy was observed.
- Donation INSERT/UPDATE is Admin or scoped Treasurer with payment capabilities. Donation DELETE is Admin-only.
- Claim UPDATE is Admin/Executive or scoped Treasurer; the policy does not itself encode a complete dual-control approval and payout state machine.
- Expense INSERT/UPDATE is Admin or scoped Treasurer with relevant capability. Expense DELETE also permits scoped Treasurer with `expenses.update`; this conflicts with the proposed immutable financial history and must be resolved.
- Fund DELETE permits Admin or scoped Treasurer with `funds.update`; fund deletion should normally be replaced by deactivation/archive after dependency checks.
- Claim beneficiary SELECT includes Admin/Executive/Auditor, scoped authorized staff, and the linked member. Beneficiary bank/identity details still need a separate DTO/column-level access boundary.

### 3.5 Documents and Storage

- `v67_documents` metadata policies check parent member/application/claim tambon for Registrar/Treasurer paths.
- Storage `docs` object policies check only `bucket_id='docs'` and role list. They do not join to `v67_documents` or validate member/application/claim parent scope.
- Consequently, metadata RLS does not prove object bytes are equally scoped. A user with the relevant role may have bucket-level object access broader than the metadata row access.
- Bucket is private, which prevents public anonymous access by default, but it does not fix authenticated role overbreadth.
- Bucket has no configured file-size limit or MIME allowlist. Add upload-intent/finalize/download by document ID, metadata binding, scope re-check, file validation, malware quarantine, retention and legal-hold controls.

### 3.6 Audit and sync ledger

- `v67_audit_events` has a read policy for Admin/Auditor; application-level update/delete policies were not observed.
- Audit immutability trigger/function exists in the inspected private function set; audit trigger chain uses a transaction advisory lock and row hashes.
- `v70_sync_operations` has an explicit RLS policy denying anon/authenticated operations; Edge Function service credentials are used for ledger operations.
- The sync ledger and domain write are separate database requests. If the business write succeeds but ledger finalization fails, the function returns a reconciliation-needed response. This is safer than blind retry but is not one atomic transaction.
- Verify every trigger path and privileged function in non-production; static metadata cannot certify full audit-chain integrity.

## 4. Edge Function review

### 4.1 `v70-sync` — active, version 7, verify_jwt=true

Positive controls:
- Platform JWT verification enabled and handler independently calls `auth.getUser`.
- Resolves active profile from `v67_profiles`.
- Uses an explicit entity/field allowlist, payload validation, request size cap, payload hash and operation key.
- Uses caller JWT for domain-table writes, so RLS applies to those writes.
- Sync ledger is denied to anon/authenticated by RLS and accessed with server credential.
- Repeated identical completed operation returns prior result; conflicting payload under same key returns conflict; pending outcome asks caller not to retry blindly.

Gaps:
- `application` **is in the deployed entity allowlist**. This corrects the earlier mapping note that said it was omitted. The earlier main UI inspection did not find an application callsite, but the Edge Function itself accepts the entity.
- Application insert/update accepts `applicant_data` and workflow fields including `status`, `submitted_at`, `decided_at`, `decision_note`. The function does not enforce the original form schema or a dedicated review/decision transition. The select projection omits `applicant_data`, but write payloads can still contain it.
- Expense update accepts `status`; function stamps `approved_by` or `paid_by` from the same caller when that status is submitted. Claim update accepts `claim_status` and stamps approval/payment timestamps. This is not equivalent to an independent approval/payout workflow.
- Member select projection includes date of birth, phone, address and notes. RLS cannot mask columns. This is too broad for a general list DTO.
- `member_fund` and `beneficiary` advertise generic delete in the function config, while table RLS is stricter. This creates inconsistent API behavior and should be replaced by explicit lifecycle commands.
- CORS is wildcard.
- Ledger insert, business write and ledger completion are separate requests; preserve reconciliation behavior until a transactional replacement is tested.

### 4.2 `member-portal` — active, version 8, verify_jwt=false

The disabled platform JWT check is consistent with a mixed custom member-session flow, but every branch must continue authenticating its own credential:
- Member login uses ID-card-derived lookup plus a six-digit PIN; PIN hash uses PBKDF2-HMAC-SHA-256 with per-member salt and 310,000 iterations.
- Member session token is generated from 32 random bytes, only its SHA-256 hash is stored, absolute lifetime is 12 hours, idle lifetime is 30 minutes, and logout/PIN replacement revokes sessions.
- PIN failures lock the member for 15 minutes after five failures.
- Staff-only actions separately validate a Supabase bearer token with `auth.getUser`, then require active `v67_profiles` Admin or Registrar; Registrar queries are constrained to its tambon.
- Member payment queries derive member ID from the verified custom session, not from a body-supplied member ID.
- CORS is wildcard; `Cache-Control: no-store` is present.

Gaps / tests required:
- Failure counters are updated by separate read/modify/write calls, not a single atomic database operation. Concurrent attempts may race; no global/IP/device rate-limit evidence was found in the inspected source.
- ID-card lookup uses a deterministic unsalted SHA-256 digest. Review a keyed server-side HMAC or equivalent privacy-preserving lookup design and migration compatibility before changing it; do not expose the lookup hash.
- Staff-issued PIN is returned once in the API response. Ensure the UI never persists/logs it, transport is TLS-only, the operator is authorized, and the event is audited.
- Test session revocation, idle expiry, absolute expiry, concurrent failures, member enumeration resistance and staff cross-tambon denial with synthetic identities.

### 4.3 `v67-user-admin` — active, version 9, verify_jwt=true

Positive controls:
- Platform JWT check plus handler `auth.getUser`.
- Checks active Admin using `v67_profiles`, the preferred authority source.
- Supports expected staff roles and permission overrides; records account create/update events.
- Revokes sessions on disable/password change.

Gaps:
- Auth user creation, profile upsert, audit insert and cleanup are separate calls. Update/disable, Auth ban, sign-out and audit are also separate calls.
- Audit insert result is not checked; the function can return success when the audit append failed.
- Profile update can succeed while Auth ban/sign-out fails, or vice versa. Define a durable operation state and reconciliation workflow.
- Self-protection and minimum-one-Admin checks are useful but need concurrency-safe tests for two simultaneous Admin demotions.
- CORS is wildcard.

### 4.4 `staff-admin` — active, version 3, verify_jwt=true

- Uses `auth.getUser`, then trusts `user.app_metadata.app_role/app_active` for Admin authority.
- Does not use `v67_profiles` as its authority source and does not append audit events in the inspected implementation.
- Role set differs from current profile roles and excludes Executive/Member.
- This is a legacy competing authority path. Do not route new Rebuild work through it.

### 4.5 `admin-users` — active, version 5, verify_jwt=false

- Platform JWT verification is disabled, but handler does require a Bearer token and calls `auth.getUser`; it then checks Admin status from `app_metadata`. This is not an anonymous no-auth handler, but it is a custom-auth surface requiring dedicated negative tests.
- Uses the legacy app_metadata authority rather than `v67_profiles`.
- Supports account create/update/delete; delete signs out then deletes Auth user, with no corresponding `v67_profiles`/audit workflow in this implementation.
- CORS is wildcard.
- Do not use for Rebuild. Inventory callers and retire only after confirming no live page or automation depends on it.

## 5. Corrected facts for the implementation matrix

1. Deployed `v70-sync` entity allowlist **does include `application`**. Earlier matrix wording that it omitted application is corrected.
2. `application` support in the function does not mean a safe workflow exists: its generic payload includes workflow fields and raw `applicant_data`.
3. Earlier UI source inspection found no application callsite in the inspected main client. Function capability and client usage are separate facts.
4. Storage object policy gap is confirmed from current `pg_policies`: role/bucket checks do not bind to `v67_documents` parent metadata.
5. No anon table grants were returned for public tables; authenticated access still relies on RLS and privileged code review.

## 6. Required remediation sequence

1. **P0 — Storage:** design object-to-document metadata authorization and validate upload/download by document ID; add MIME and size limits.
2. **P0 — Workflow:** remove application/claim/expense status transitions from generic sync and define dedicated commands with state machine, expected version, reason/evidence, authority and separation-of-duties checks.
3. **P0 — Financial deletion:** resolve Treasurer expense/fund DELETE and Admin donation DELETE against immutable history; prefer archive/reversal.
4. **P1 — DTO privacy:** replace broad member projection and applicant JSON write acceptance with approved field-level schemas.
5. **P1 — Admin authority:** keep `v67_profiles` as sole authority; inventory, migrate and retire legacy Admin functions after dependency review.
6. **P1 — Admin transaction/audit:** make profile/Auth changes recoverable and audit append mandatory/atomic or use a durable command/outbox with reconciliation.
7. **P1 — Member portal:** atomic PIN failure counters, rate limits and synthetic security tests; assess HMAC lookup migration.
8. **P2 — CORS and observability:** restrict expected browser origins; log request IDs and safe error codes without tokens/PII.
9. Run API and RLS negative tests as separate authenticated test users for all four tambons, Admin, Executive, Registrar, Treasurer, Collector, Auditor and Member; include direct Data API, Edge Function and Storage routes.
10. Only after non-production proof, request separate approval for staging. Production writes, Preview, Merge and Deploy remain separately gated.



## 8. Supabase advisor results (20 Dec 2026)

Security advisor:
- **12 INFO findings** report RLS-enabled tables without policies in `maintenance_backup`. A separate schema privilege check returned `USAGE=false` for `anon`, `authenticated` and `service_role` on that schema. These appear isolated from those API roles in the inspected grants; preserve the restriction and verify no exposed schema configuration changes.
- **1 WARN**: `public.v67_admin_correct_member_fund_relationship(...)` is a `SECURITY DEFINER` function executable by `authenticated`. Its body was inspected: it checks `auth.uid()`, active Admin role from `v67_profiles`, a 10–1000 character reason, expected old relationship identity, row lock, active target fund, and appends chained audit events in the same transaction. These controls reduce risk but do not remove the exposed RPC surface. Prefer moving the privileged operation behind a non-exposed trusted boundary or tightly restricting EXECUTE and testing all negative cases.
- **1 WARN**: leaked-password protection is disabled in Supabase Auth. Enable after reviewing the user-facing password policy and account recovery impact.

Performance advisor:
- **12 INFO** findings concern missing primary keys in `maintenance_backup` snapshot tables; the backup schema is not usable by anon/authenticated/service_role in the privilege check.
- **27 INFO** unused-index findings were reported. Do not drop indexes from one snapshot alone; confirm a representative usage window, query plans, and write cost before considering cleanup.

The advisor findings are separate from the direct P0 application release blockers. No advisor remediation was applied.

## 9. Additional verification notes

- Supabase documentation confirms `verify_jwt=false` disables the platform JWT check; a handler that intentionally supports a custom session must authenticate every request itself. The `member-portal` and `admin-users` handlers do perform their own checks, but remain subject to the branch-specific controls described above.
- `maintenance_backup` schema USAGE was false for anon, authenticated and service_role in the read-only check; its advisor warnings should not be confused with public-schema exposure.
- The public SECURITY DEFINER correction RPC is a deliberate Admin-only operation by its function body, but the advisor warning remains until the exposed function boundary is redesigned or its execute privileges are tightened and re-tested.

## 10. Release decision

**Rebuild V1 is not ready for live backend connection.** The highest blockers are Storage object scope, generic workflow status writes, financial hard-delete policies, and broad PII projections. This audit does not authorize or perform changes to the live Supabase project.
