# V103.21 — Edge Function and SECURITY DEFINER RPC Authorization Audit

Status: repository-source audit only. The audit reads tracked source at main commit `ec0e42fc9a9ee5d370262a652ae5e3d3f69c3096`. It does not establish that these files match currently deployed Edge Function versions or applied Production database functions.

No live Supabase catalog/function inspection, migration apply, Edge Function deployment, Auth/Storage change, secret change, business-data read/write, PR, Preview, Merge, or Deploy was performed.

## 1. Scope

Reviewed:
- `supabase/functions/v70-sync/index.ts`
- `supabase/functions/application-read/handler.ts` and `index.ts`
- `supabase/functions/member-portal/index.ts`
- `supabase/functions/v70-sync/*guard*.mjs`, idempotency and reconciliation helpers
- `supabase/migrations/20261220120000_v10160_nonforgeable_member_fund_correction.sql`
- `supabase/migrations/20261220133000_v10163_admin_correction_idempotency.sql`
- `supabase/migrations/20261220150000_v10165_revoke_legacy_admin_correction_service_role.sql`
- `supabase/source-only-migrations/20261217100000_member_portal_atomic_lockout.sql`
- `supabase/source-only-migrations/20261217120000_member_portal_ip_rate_limit.sql`
- prior repository audit notes for deployed legacy account-admin and Storage paths.

Only three Edge Function source directories are tracked under `supabase/functions/` in the audited main tree: `application-read`, `member-portal`, and `v70-sync`. Older deployed functions such as `v67-user-admin`, `staff-admin`, and `admin-users` are not present in this tracked source tree; their historical behavior is summarized separately in V102.25 from a prior read-only deployed-source inspection and must be rechecked against live versions.

## 2. Executive findings

1. **v70-sync uses service_role for authentication/profile lookup and operation-ledger management, but uses the caller JWT for business table DML.** This preserves RLS as a second enforcement layer for business rows. However, the handler only checks that the profile is active; it does not resolve the approved capability matrix or exact staff-to-fund assignment itself. Current safety depends on the deployed RLS policies matching the request and on the Edge Function source actually deployed.
2. **The generic v70-sync application entity remains a generic application CRUD path: a direct generic insert/update path in source.** Its allowlist accepts application insert/update fields, and business writes use caller-JWT PostgREST. This conflicts with the later atomic application command design if both paths are enabled. Do not add this entity to a client allowlist or enable it in Production until the dedicated atomic command owns the lifecycle and the generic route is blocked.
3. **application-read uses caller JWT, not service_role, and requires active Admin or Registrar.** Registrar permission override is checked; the database RLS policy remains the row-scope authority. It returns minimized summary columns, but its summary roles Executive/Auditor return 503 because a separate summary-only service is not implemented. This is fail-closed, but it is an availability gap, not a completed summary feature.
4. **member-portal uses service_role for all member and staff database operations.** It authenticates member sessions with opaque hashed tokens and filters member-scoped queries in code, but service_role bypasses RLS. The function therefore carries the full authorization burden. It must have strong ID/session/member binding, input validation, per-action authorization, and live deployed-version verification.
5. **Member portal staff branch checks only active profile + role Admin/Registrar.** Registrar queries are filtered by profile tambon in the handler; Admin is global. The code does not check `permission_overrides` or a dedicated member-portal capability before issuing/resetting PINs or searching members. The allowed actions need a business-approved capability matrix, and exact fund scope is not represented in this member-only workflow.
6. **Member portal lockout/rate-limit RPCs are in source-only migrations.** The member-portal handler calls these RPCs, but the corresponding SQL files are explicitly under `supabase/source-only-migrations/`. Do not assume those functions/tables are deployed. The handler fails closed when public rate-limit support is unavailable, which may make login/activation unavailable until the matching rollout is applied.
7. **Admin member-fund correction V2 is a database-owned SECURITY DEFINER operation.** Source derives actor from `auth.uid()`, checks active Admin role via the private profile helper, validates reason/expected old identity/target, uses an idempotency ledger, and has a one-use transaction-bound correction capability enforced by the lifecycle trigger. V101.65 revokes the legacy six-argument function from all roles including service_role. Still verify exact live EXECUTE grants, function owner, pinned search_path, trigger binding and applied migration sequence before relying on it.

## 3. Per-function analysis

### 3.1 `v70-sync`

**Positive controls in source**
- Requires a bearer token and validates it with `admin.auth.getUser(token)`.
- Resolves the active `v67_profiles` row using the verified actor UUID; it does not authorize from a client-supplied actor ID or JWT app_role.
- Uses a server-side entity/field allowlist and validates operation key, entity, operation, ID shape, payload size, enum values and selected field formats.
- Writes the operation ledger with service_role, but constructs a second Supabase client with the caller bearer token for business table insert/update/delete. RLS therefore applies to those business DML requests.
- Generic hard delete is disabled for every listed entity in the current source configuration.
- Separate pure guards reject generic refunds and protected financial state transitions; comments explicitly say these helpers do not replace database authorization or an atomic command.

**Material gaps**
- The profile query selects only `user_id,app_role,is_active,tambon_id`; it does not load `permission_overrides`, resolve capability, or check an exact fund assignment.
- The function's source does not independently verify the caller's role/capability for each entity/operation before opening the ledger. It relies on RLS for the caller-JWT DML, which is an important but external dependency.
- `application` is still listed in TABLES with insert/update fields. The write path can issue direct generic DML to `v67_applications`. This is not the atomic transaction design from V103.12–V103.15 and may bypass lifecycle history/idempotency atomicity if its table policies allow the request.
- Ledger reservation and business DML and ledger finalization are separate requests/transactions. A successful business write followed by failed ledger finalization can leave an uncertain pending ledger entry. The source itself returns 503 with an instruction to inspect before retrying.
- Error handling maps a number of database failures to client responses, but the outer catch returns the caught validation message (truncated). Ensure no sensitive database detail is placed in thrown errors; prefer stable safe error codes.
- CORS uses wildcard origin. This is not itself an authorization bypass because bearer authentication is required, but it is broader than a strict browser-origin allowlist and should be justified or narrowed independently.

**Disposition**
Keep caller-JWT business writes and RLS; do not replace with service_role business writes. Remove application writes from this generic endpoint only as part of an approved, tested transition to the dedicated atomic application command. Keep financial transitions behind dedicated atomic commands.

### 3.2 `application-read`

**Positive controls**
- Uses verified bearer JWT and caller-JWT database client for all queries.
- Requires an active profile matching the verified Auth user.
- Only Admin and Registrar can read through this handler; Registrar's `applications.read` override is evaluated, with malformed overrides denied.
- Executive and Auditor are explicitly refused until a separate summary-only endpoint exists.
- Selects a limited summary column list and applies a maximum result limit of 100.
- Uses no-store cache headers and does not expose raw DB errors or applicant PII in error messages.
- CORS origin list must be configured; absent/invalid config returns 503.

**Gaps / follow-up**
- The handler's own role/permission check is not an exact fund assignment check. It relies on caller-JWT RLS for row scope. The source audit V103.19 noted no explicit fund/tambon predicate in the endpoint query; live RLS must be checked.
- The returned DTO and columns must be kept aligned. Do not expand this to `applicant_data` or evidence fields.
- Executive/Auditor summary capability is not implemented; keep the 503 rather than silently returning empty rows.

### 3.3 `member-portal`

**Positive controls**
- Public activation/login uses generic failure messages and performs dummy PBKDF2 derivation for missing credentials.
- Password/PIN hashes use PBKDF2-HMAC-SHA256 with per-credential salts and 310,000 iterations in source.
- Session bearer tokens are random, stored as SHA-256 hashes, expire after 12 hours, and are revoked after idle timeout, logout, and credential changes (other sessions).
- Session reads are bound to the session's member_id; payment queries filter by that member_id and paid status.
- Staff requests validate the staff bearer token and load the current active profile. Staff actions are limited to Admin/Registrar in source; Registrar search and PIN issuance are filtered to the profile tambon.
- PIN replacement revokes existing member sessions before updating the credential, failing safely if revocation fails.
- Public activation/login rate limit calls fail closed if trusted client IP is unavailable or rate-limit RPC fails.

**Material concerns**
- The function constructs a Supabase client with a service key and performs member/credential/session/payment/event reads and writes through that client. RLS does not protect these operations; every query and branch must enforce authorization in application code.
- Staff branch checks only active profile and role Admin/Registrar. It does not check `permission_overrides` or a named `member_portal.credentials.issue`/member-read capability. This is broader than a capability-first model.
- Member session validity is checked against the session row, but the shown `getMemberSession` flow does not re-check current member eligibility/status or whether the member has been suspended/archived before returning profile/payment data. Define and test whether those statuses should block portal access.
- Member activation uses the ID-card hash plus one-time PIN. Ensure the ID-card hash and PIN provisioning source, issuance audit, uniqueness and recovery process are controlled; never log or expose raw ID card values.
- Member portal event insertion occurs after some operations, not in the same transaction as credential/session changes. A successful credential update followed by event-write failure may leave an incomplete audit trail. Critical actions should use a database transaction or durable outbox.
- Password change updates the password and revokes other sessions in separate requests. A failure between them can leave some other sessions active. Username change has the same multi-request pattern.
- `member_activate` updates credential fields then separately reads payments, issues a session and writes an event. Define a compensating/atomic command boundary and ensure partial failures cannot create inconsistent credentials or orphan sessions.
- CORS is wildcard. Bearer/session token validation is still mandatory; nevertheless consider a strict origin allowlist for browser clients.

**Deployment mismatch**
The handler calls `v67_member_portal_check_ip_rate_limit`, `v67_member_portal_record_failed_attempt`, and `v67_member_portal_record_success`. The source SQL for these is in `supabase/source-only-migrations/`, not the normal migration directory. This repository layout does not prove that the RPCs are deployed. The handler fails closed if the rate-limit RPC is unavailable; PIN/password verification paths also fail if lockout RPCs are missing.

### 3.4 Admin member-fund correction V2

**Positive controls in source**
- SECURITY DEFINER with empty search_path and fully qualified objects.
- Actor derived from `auth.uid()`; active role resolved by `private.v67_profile_role()`; only Admin accepted.
- Requires meaningful reason and non-null expected/current/target identities.
- Locks the exact relationship row, compares expected old member/fund, checks target member and fund, active fund requirement, and duplicate relationship.
- V101.60 trigger uses a transaction-bound, backend-bound, actor-bound, exact-row/exact-old-and-new-identity one-use capability, rather than caller-settable GUC state.
- V101.63 adds idempotency key/payload matching and same-transaction operation result/audit behavior.
- V101.65 revokes the legacy six-argument function from PUBLIC, anon, authenticated and service_role.

**Required live verification**
- V2 function EXECUTE grant must be authenticated-only (or otherwise explicitly approved); verify no PUBLIC/anon/service_role grant remains.
- Verify owner, SECURITY DEFINER, `proconfig` search_path, argument signature, trigger definition, capability table privileges and applied migration order.
- Confirm the V2 function performs all actor/profile checks and returns the stored result on exact idempotent replay.
- Test with real Auth JWTs in a disposable Supabase environment; the repository's PostgreSQL Auth shim does not prove GoTrue/PostgREST behavior.

## 4. Cross-cutting authorization rules

- Never authorize from client-supplied actor ID, role, fund ID, tambon ID, or permission booleans.
- Prefer verified Auth user ID plus current active `v67_profiles` role and `permission_overrides`.
- Resolve explicit exact-fund assignment for staff operations; profile tambon is not a substitute for fund assignment.
- If a function uses service_role for business data, treat it as a privileged application server: perform explicit authorization before every read/write and revalidate before sensitive finalize/download actions.
- Keep caller-JWT RLS for normal staff data operations whenever possible.
- Every critical multi-row/multi-system operation needs a single database transaction or a durable outbox/reconciliation design.
- SECURITY DEFINER requires explicit owner, pinned search_path, fully qualified names, minimal EXECUTE grants, actor derivation, scope validation and adversarial tests.

## 5. Required disposable integration tests

1. v70-sync: missing/invalid JWT, inactive profile, forged actor/role/fund/tambon, each entity/operation × role × permission override × exact fund × tambon.
2. v70-sync application: direct generic insert/update denied after dedicated atomic command is ready; lifecycle history/audit/idempotency atomicity verified.
3. v70-sync: ledger insert success + business write failure; business write success + ledger finalize failure; duplicate key replay; concurrent identical keys.
4. application-read: Admin allow, Registrar allow/deny override, cross-tambon/fund denial, Executive/Auditor 503 until summary service exists, DTO never returns raw applicant_data.
5. member-portal: no secret exposure; wrong ID/PIN/password; lockout RPC present/missing; IP header spoofing; member suspended/archived; cross-member session substitution; session expiry/idle/logout; password/username change failure injection; event write failure; staff Registrar cross-tambon PIN issue denied; unauthorized staff capability denied.
6. Member portal source-only RPCs: confirm execute grants only to service_role, reject anon/authenticated, invalid limits and malformed IP hash, atomic concurrent lockout increments.
7. V2 correction: non-Admin, inactive Admin, missing actor, malformed reason, changed expected identity, duplicate target, inactive target fund, forged GUC/capability, concurrent duplicate idempotency key, exact replay and different-payload key reuse.
8. Legacy account admin and Storage: re-fetch currently deployed versions; verify role downgrade/upgrade, Auth app_metadata/profile consistency, global sign-out and legacy bucket access. Prior V102.25 evidence is historical and not a current live attestation.

## 6. Release decision

**NO-GO for enabling generic application writes, member-portal staff PIN administration, or any new service-role write path in Production solely on the basis of this source audit.**

The next safe step is a dedicated source-level contract and disposable integration harness. No new Production migration or Edge Function deployment is authorized by this audit. Reconcile deployed Edge Function versions and live SQL function grants before claiming the source matches Production.

## 7. Non-actions

No live Supabase query was made. No SQL migration or function was applied. No Edge Function was deployed. No Auth role, user, session, secret, Storage policy, business record or member credential was read or changed in Production. No PR, Preview, Merge or Deploy occurred.
