# V103.12 — Application Atomic Transaction and Command Design

Status: design-only document based on repository source. No migration, SQL, RPC, Edge Function, frontend runtime, or data changes.

Baseline: main at 6e4c34292fd606821857a7b3982891c6caeef0de.
Related design branches (not assumed merged): V103.09 application data/privacy; V103.10 evidence source trace; V103.11 application lifecycle contract.
Related main-branch evidence: V101.20 atomic financial command contract; V101.23 application/fund duplicate contract; V101.80 atomic Sync preflight; V70 Sync ledger migration and source.

## 1. Executive decision

The application lifecycle requires a dedicated database-owned command boundary. Do not enable application writes by adding `application` to the generic `v70-sync` browser allowlist or by using separate REST requests for the application row, history, evidence metadata, and idempotency ledger.

The target is one PostgreSQL transaction per business command. The transaction must include:

1. Actor and exact scope authorization.
2. Idempotency reservation/replay.
3. Application row lock and expected-version check.
4. Server-side payload and status-transition validation.
5. Fund/program eligibility and same-fund duplicate enforcement when the identity/fund mapping is verified.
6. Application mutation.
7. Append-only application history and existing row-audit trigger.
8. Evidence metadata association changes only when a separately authorized evidence command is included.
9. Durable command result and any transactional outbox event.
10. Commit as one unit.

A failure at any point rolls back every database effect from that command. A network timeout after commit is resolved by retrying the same actor/key/payload and replaying the original result.

**This is a target architecture, not an implementation or authorization to deploy.**

## 2. Source facts and gaps

### 2.1 Current application schema

The inspected core migration defines `v67_applications` with application identity, legacy ID, applicant member link, `applicant_data`, tambon, status, submission/decision fields and timestamps. It has no normalized `fund_id` in the inspected schema.

The generic `v70-sync` application allowlist includes `legacy_id`, `application_no`, `applicant_member_id`, `applicant_data`, `tambon_id`, `status`, `submitted_at`, and `decision_note`; update allows a similar subset. It does not bind the application to a normalized fund.

The `v70_sync_operations` migration's entity CHECK does not include application. The ledger has a unique `(user_id, operation_key)` constraint and is denied to anon/authenticated, with service_role DML.

### 2.2 Existing generic Sync transaction boundary

The reviewed Edge Function performs these as separate requests/transactions:

- inserts a pending `v70_sync_operations` row using a service-role client;
- performs business-table DML using a separate client carrying the caller JWT;
- finalizes the operation ledger through another service-role request.

A failed finalization after successful business DML can leave an ambiguous result. The same key can be reconciled, but the business mutation and ledger completion are not atomic.

Do not reuse this pattern for application commands.

### 2.3 Existing audit behavior

The repository migration creates an AFTER INSERT/UPDATE/DELETE row trigger on `v67_applications`. The trigger derives actor from `auth.uid()`, resolves role from the active profile helper, serializes the audit hash chain with a transaction-scoped advisory lock, and inserts an immutable `v67_audit_events` row.

That row-audit event is in the same PostgreSQL transaction as the application row mutation. It records changed field names and entity identity, not a complete business lifecycle timeline or an approval payload binding.

The row trigger is valuable but insufficient alone. The application command also needs a purpose-built append-only lifecycle history record with prior/new status, version, reason, command reference, actor and event time. Do not duplicate applicant PII or file bytes into audit metadata.

### 2.4 Application duplicate and fund-binding gaps

- No normalized `fund_id` exists on the inspected application table.
- Historical application data may carry a legacy `funds` array or labels, but these are not an authoritative normalized relationship.
- The same-fund duplicate rule and cross-fund warning require trusted identity plus exact eligible fund.
- The current welfare fund is collection-only and must not become an application target.
- The proposed identity HMAC and blocking-status rules in V101.23 remain subject to source reconciliation and business approval.
- No same-fund uniqueness constraint can safely be added until historical applications are mapped without guessing.

### 2.5 Evidence and history are separate

V103.10 found distinct legacy card, attachment, blob, normalized document metadata, signature, screening, version and timeline paths. The normalized application adapter does not hydrate all those fields. V103.12 therefore does not fold binary uploads or historical evidence migration into the application-row command. Evidence requires its own parent-bound authorization and upload lifecycle, while metadata association can be enlisted in a transaction only after that contract is implemented.

## 3. Command model

Do not expose generic table/column CRUD. Expose narrow commands with explicit allowed transitions:

| Command | Expected source state | Target state | Required transaction effects |
|---|---|---|---|
| `application.create_draft` | None | draft | Create row, initialize version, history event, row audit, command result |
| `application.update_draft` | draft | draft | Lock row, compare expected version, allowlisted field update, version/history, row audit, result |
| `application.submit` | draft | submitted | Revalidate full form, consent and program eligibility; duplicate lock/check; submission time; history/audit/result |
| `application.return_for_correction` | submitted/under_review | returned or canonical equivalent | Authorized review transition, reason, history/audit/result |
| `application.resubmit` | returned | submitted | Revalidate fields and evidence references, duplicate lock/check, new version/history/audit/result |
| `application.start_review` | submitted | under_review | Authorized scoped reviewer transition, history/audit/result |
| `application.approve` | under_review | approved | Validate decision capability and eligibility; immutable decision/history/audit/result |
| `application.reject` | under_review | rejected | Require decision reason; immutable decision/history/audit/result |
| `application.cancel` | draft/submitted, policy-dependent | cancelled | Authorized cancellation and reason; preserve record/history/audit/result |
| `application.correct_admin` | Explicitly approved source states | Same or approved next state | Admin-only correction with reason, field allowlist, before/after version references and audit |

The status names above are a target vocabulary. The existing UI has legacy labels such as `pending`, `returned`, and `withdrawn`, while the normalized table/Edge Function uses `draft`, `submitted`, `under_review`, `approved`, `rejected`, and `cancelled`. Before implementation, define a single canonical status enum and explicit lossless UI mapping. Do not silently reinterpret historical labels.

A transition matrix must be approved by the business owner before any runtime write is enabled. The table above is not an assertion that all roles or transition rights are approved.

## 4. Command envelope and trusted values

Logical request fields:

- `operation_key`: stable client-generated random idempotency key, scoped to authenticated actor; use the same key for every retry of the same intent.
- `command_type`: fixed command name from the allowlist.
- `application_id`: required for commands targeting an existing application; server allocates the ID for create.
- `expected_version`: mandatory for updates and transitions.
- `payload`: command-specific, allowlisted fields only.
- `reason`: mandatory for reject, cancel, Admin correction, sensitive override, and other approved reason-bearing actions.
- `source_form_version`: explicit form schema/version identifier for historical form compatibility.

Never accept these as trusted caller values: actor ID, role, permission, tambon authority, fund assignment, decision actor, created/updated timestamps, status transition attribution, application number allocation, identity HMAC, audit fields, version counter, or Storage path.

The database derives actor from `auth.uid()`, resolves active profile and permissions, validates fund assignment, stamps time and actor, and allocates stable identifiers.

The server should return only a minimized command result: application ID, application number, canonical status, version, timestamps needed by the caller, and minimal warning codes. It must not return full applicant JSONB, identity HMAC, internal object paths or unrelated cross-fund records.

## 5. Atomic transaction algorithm

The following sequence is one database transaction:

1. Require non-null `auth.uid()`; resolve the active `v67_profiles` record. Reject missing, inactive or suspended actors.
2. Resolve effective capability and exact fund/program assignment from authoritative database records. Admin has full operational authority, but sensitive cross-scope reveal/correction/export still requires reason and audit. Do not infer fund authority from tambon equality.
3. Validate command name, request shape, field allowlist, payload limits, source form version and required reason.
4. Canonicalize the payload inside the trusted database boundary and compute a cryptographic payload hash. The browser's supplied hash is never authoritative.
5. Reserve the idempotency row under unique `(actor_id, operation_key)`. Use a unique constraint and conflict-safe insert/row lock. The command record must be in the same transaction as the application mutation.
6. On same actor/key:
   - same command and same payload hash, completed: return the original stored result without another mutation;
   - same key but different command or hash: stable conflict;
   - concurrent in-flight request: wait on the unique-key conflict/lock, then replay the committed result or return an in-progress response tied to the same key;
   - unknown or corrupted command state: fail closed and preserve a reconciliation reference.
7. For existing applications, lock the parent row with `SELECT ... FOR UPDATE`. Verify expected version and permitted source status. A stale version returns a conflict without writing.
8. Resolve the application-fund/program relationship. For new submissions, require an approved active application-eligible fund and reject collection-only welfare. Legacy/null/ambiguous mappings remain in a restricted reconciliation state; never guess from tambon, display text, or member number.
9. Validate the submitted payload server-side against the approved form schema. Preserve original Thai labels and field meanings. Validate age, application period, eligibility, required fields, consent, beneficiary and evidence-presence rules using the approved rule version.
10. If identity/fund duplicate rules are ready, derive identity HMAC server-side, acquire a transaction-scoped lock for the identity/fund pair, check same-fund blocking applications and cross-fund relationships, and rely on a partial unique index as the final race guard. Return only a minimal cross-fund warning. If identity/fund prerequisites are not ready, submission fails closed.
11. Apply the single permitted application transition and database-stamped attribution.
12. Insert the append-only lifecycle history event, including command ID, application ID, prior/new status, prior/new version, actor, event time, reason code/text where policy allows, changed field names, and source form/rule version. Do not store applicant PII snapshots in the event.
13. Let the existing application row-audit trigger write its immutable event in this same transaction. Verify trigger presence in the disposable database before tests; do not rely on repository source as proof of deployed trigger parity.
14. Insert any transactional outbox event required for notifications. Delivery happens after commit; the outbox record is atomic, external LINE/email delivery is not part of the database transaction.
15. Store the final minimized response and completion state in the idempotency row.
16. Commit. Any exception or failed precondition rolls back the idempotency reservation, application row, history, row audit, and outbox event together.

Do not perform Storage byte uploads inside the PostgreSQL transaction. Use a separately authorized upload reservation and private object upload flow; only bind verified metadata to the application through a later transactional command. Orphan cleanup must be explicit and must never delete legacy objects during rollout.

## 6. Idempotency ledger design

A dedicated application command ledger is preferred for this first implementation because the existing `v70_sync_operations` table:
- is intentionally server-only;
- has a current entity CHECK that excludes application;
- models generic CRUD rather than lifecycle commands;
- is written in separate service-role transactions by the existing Edge Function.

Possible logical columns for a new private command ledger (names are illustrative, not approved schema):

- command UUID primary key;
- actor UUID derived from `auth.uid()`;
- operation key;
- command type;
- application UUID, nullable for create until assigned;
- canonical payload hash;
- source/target version;
- status constrained to pending/completed (failure exceptions roll back; no durable false-failed marker after rolled-back business work);
- minimized result JSON;
- created/completed timestamps;
- optional request/correlation ID.

Required unique key: `(actor_id, operation_key)`.

The idempotency ledger must not be directly selectable or writable by browser clients. The RPC owns the ledger row and result. Do not use service-role Edge Function writes as a second transaction. A narrowly scoped database command may use SECURITY INVOKER if the necessary grants/RLS can be preserved. If SECURITY DEFINER is required, it must be in a non-exposed schema, owned by a tightly controlled role, use an empty fixed search_path and fully qualified names, derive actor from auth.uid(), explicitly reproduce every required authorization predicate, and have reviewed EXECUTE grants. Never use BYPASSRLS or table-owner shortcuts.

Do not finalize the executor role or function security mode in this document; the executor-role RLS parity matrix and catalog/privilege preflight must be completed first.

## 7. Application history and audit contract

Keep the responsibilities distinct:

- `v67_audit_events`: immutable row-change evidence from database triggers; changed field names and hash-chain continuity.
- Application lifecycle history: human-readable business events and status/version transitions.
- Command ledger: retry/replay and original command result.
- Transactional outbox: post-commit notification intent.
- Evidence metadata/version records: identity and parent relationship for documents; no binary bytes in row history.

All records created by one application command must commit or roll back together. Audit/history rows are append-only; no ordinary update/delete route. Corrections are new events, not rewriting prior history.

Audit metadata must not contain full ID card number, raw applicant_data, beneficiary data, health declarations, document bytes, signed URLs, HMAC values, secrets, or unrestricted free-text form values.

## 8. Duplicate, fund and identity guard

Do not implement a unique constraint until the source and policy prerequisites are met.

Before submission can be enabled:
- define the exact eligible application fund/program register and explicitly exclude collection-only welfare;
- define the authoritative application-to-fund relation;
- reconcile historical applications from verified source evidence;
- confirm the blocking status set and resubmission semantics;
- design a keyed HMAC identity token and key version/rotation;
- define same-fund identity lock key and partial unique index;
- prove cross-fund warning does not disclose another person's or fund's details.

Same-fund duplicate prevention must be enforced inside the same transaction as submission. Cross-fund match remains warning-only. A browser-only pre-check is advisory and cannot authorize the insert.

## 9. Notification outbox

The database transaction may insert a minimal outbox row containing:
- event ID;
- event type;
- application ID;
- intended recipient reference resolved server-side;
- minimal template key and locale;
- created time and delivery state.

Do not put applicant PII, identity number, health, beneficiary details or full form payload into the outbox. A worker sends LINE OA or other notification only after commit. Retries use the outbox event ID for delivery idempotency. A failed LINE delivery must not roll back a submitted application; it remains a retryable notification failure.

Recipient resolution and message content must be reviewed separately, and the member portal must not receive staff-only application details.

## 10. Failure, rollback and retry matrix

| Failure point | Required result |
|---|---|
| Authentication/profile/capability failure | No command, application, history, audit, or outbox effect |
| Invalid payload/form version | Entire transaction rolled back |
| Fund missing, inactive, or collection-only | Submission rejected; no application transition |
| Legacy fund mapping ambiguous | Keep record unchanged; route to authorized reconciliation |
| Same-fund duplicate | Stable conflict; no new submitted row |
| Cross-fund match | Submission may continue with minimal warning only if target is eligible |
| Stale expected version | Conflict with current version metadata only; no mutation |
| Concurrent same-key request | One command; other request replays same result |
| Same key/different payload | Conflict; no second mutation |
| Concurrent same identity/fund submissions | At most one blocking submitted application |
| Application update succeeds but history insert fails | Entire transaction rollback |
| Row-audit trigger fails | Entire transaction rollback |
| Outbox insert fails | Entire transaction rollback; no silent missing notification intent |
| Network loss after commit | Retry same key; return original stored result |
| Notification delivery fails after commit | Application remains committed; outbox retries independently |
| Storage upload fails before association | No evidence metadata association; preserve existing evidence |
| Evidence association fails | Database association rolls back; private uploaded object is quarantined/cleanup candidate, not immediately deleted |

## 11. Required implementation/test sequence

### Phase A — source and policy readiness
1. Reconcile V103.09–V103.11 branch documents; do not assume their commits are in main.
2. Confirm actual application form versions and authoritative fund mapping.
3. Confirm status transitions, return/resubmit behavior, decision roles and reason requirements.
4. Complete application history schema inventory and check for existing event/version tables.
5. Complete executor-role catalog, grant, RLS, trigger and function privilege preflight.
6. Define canonical identity HMAC and key rotation.

### Phase B — disposable database prototype
1. Implement the narrow application command and ledger in an isolated disposable PostgreSQL/Supabase environment only.
2. Keep the current generic v70-sync application entity unreachable from the browser.
3. Test rollback at each injected failure point.
4. Test same-key replay, changed payload conflict, concurrent requests, network loss after commit and pending recovery.
5. Test exact fund assignment, all four tambons, every relevant role, permission overrides, Admin cross-scope audit, same-tambon-but-unassigned denial and welfare rejection.
6. Test duplicate HMAC identity with and without member ID, cross-fund warning privacy, concurrent same-fund submission and stale version.
7. Verify history and row-audit records are atomic and immutable.
8. Verify no PII leaks to ledger response, history metadata, logs, outbox, browser cache or telemetry.

### Phase C — rollout readiness
1. Run legacy-vs-normalized parity comparison using synthetic fixtures and separately authorized read-only reconciliation.
2. Verify existing application rows and form output remain unchanged.
3. Wire the browser only after server command, DTO, evidence, and authorization tests pass.
4. Preserve Admin-only Production login until role-specific loader and privacy gates are met.
5. Obtain separate explicit approval before any schema migration, Edge Function release, Preview, Merge or Production deployment.

## 12. Acceptance criteria

- One command equals one database transaction for application row, idempotency result, history, row audit and outbox.
- No separate service-role ledger finalization request.
- Same actor/key/payload replays exactly one result.
- Changed payload under same key is rejected.
- Concurrent same identity/fund submissions cannot create two blocking applications.
- Every update/decision requires an expected version.
- Every command resolves actor and authorization from the verified JWT and current database records.
- No caller-supplied role, actor, fund authority, status attribution, version or timestamp is trusted.
- All evidence reads/writes remain independently parent-bound and authorized.
- Historical records, original form labels and historical evidence are preserved.
- No PII is copied into idempotency result, audit metadata, logs or notification outbox.
- The welfare fund remains collection-only.
- All failure injection tests prove rollback.
- Admin retains full authorized operational capability with sensitive actions audited.
- No non-Admin Production access until loader, DTO and scope gates are complete.

## 13. Explicit non-actions

- No Production Supabase query, data read, or mutation.
- No application/member/fund/payment/evidence/audit rows changed.
- No SQL migration, schema, table, index, trigger, function, RPC, grant, role, RLS policy, Storage policy/object, Auth, secret or Edge Function changed.
- No frontend runtime code or generic Sync allowlist changed.
- No application write path enabled.
- No Vercel Preview, Deploy, PR or Merge created.
- No claim that source-only or disposable PostgreSQL tests certify deployed Supabase Production.

**Release status: design-only. The application write path remains disabled pending business decisions, disposable integration tests and explicit approval.**
