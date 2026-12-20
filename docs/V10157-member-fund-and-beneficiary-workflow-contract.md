# V101.57 — Member-Fund and Beneficiary Workflow Contract

## Status and safety boundary

Design contract only. This document defines the next backend implementation boundary; it is not executable SQL, an API implementation, or permission to alter Production. No schema, RLS, grant, trigger, Auth, Storage, Edge Function deployment, Vercel Preview, merge, or deployment is included.

## 1. Current source facts

- `v67_member_funds` has `id`, `member_id`, `fund_id`, `status` (`active`, `inactive`, `ended`), `joined_at`, `created_at`, and a unique `(member_id, fund_id)` constraint.
- `member_id` cascades on parent member deletion; `fund_id` is a normal FK.
- Treasurer relationship scope is same-tambon member + same-tambon non-central fund with effective `funds.update`; Admin has cross-tambon scope.
- Current generic Sync source permits member-fund INSERT (`member_id`, `fund_id`, `status`, `joined_at`) and UPDATE (`status`, `joined_at`), and blocks DELETE. The current branch's fail-closed guard now rejects all generic member_fund operations. Direct PostgREST remains a separate database boundary.
- `v67_member_beneficiaries` currently has `id`, `member_id`, `full_name`, `relationship`, `phone`, `age`, encrypted/hash/last-four ID-card fields, and `created_at`. It has no lifecycle status, effective dates, or replacement link in the inspected core migration.
- Current beneficiary RLS allows Admin or same-tambon Registrar to INSERT/UPDATE; Admin only can DELETE. Generic Sync allows insert/update fields but current branch guard rejects all generic beneficiary operations.
- The existing row audit writer is a SECURITY DEFINER trigger function. It serializes the global hash chain with `pg_advisory_xact_lock(hashtext('v67_audit_chain'))`, reads the latest event hash, and inserts the row event in the same business transaction. It uses `auth.uid()` for actor attribution and records `SYSTEM` in the hash input if actor is null.
- The reviewed audit trigger inventory does not attach the row audit trigger to `v67_member_funds` or `v67_member_beneficiaries`.

## 2. Non-negotiable invariants

1. No generic CRUD path for member-fund or beneficiary records. All writes use dedicated, named workflow commands.
2. Actor identity comes from authenticated context (`auth.uid()`), never a caller-supplied actor id.
3. A missing actor is a hard failure for human lifecycle commands; do not silently create `SYSTEM`-attributed member/beneficiary changes.
4. Authorization, validation, business mutation, audit append, and idempotency result must commit or roll back in one database transaction.
5. A retry with the same actor + idempotency key + identical canonical payload returns the original result; reuse with a different payload is a conflict.
6. Ordinary authenticated users cannot hard-delete these relationship/history rows. Retire, end, suspend, or replace through explicit lifecycle commands.
7. Admin has broad operational authority, but every exceptional correction remains attributable, reasoned, idempotent, and auditable. Admin is not an audit bypass.
8. Treasurer remains limited to same-tambon members and non-central funds, with effective `funds.update`. Central-fund relationship operations remain Admin-only under the current scope contract.
9. Registrar beneficiary management remains Admin or same-tambon Registrar under the current RLS business scope. Member self-service must not expose beneficiary PII unless a separately reviewed requirement authorizes it.
10. No application, payment, donation, claim, receipt, or welfare collection workflow is changed by this contract.

## 3. Member-fund lifecycle commands

### 3.1 `member_fund_add`

Purpose: create the one canonical relationship between a member and a fund.

Inputs: member id, fund id, joined date, idempotency key, optional operator reason/reference where required by the business process.

Required checks:
- authenticated active profile and `funds.update` permission, except Admin which retains its existing broad permission behavior;
- Treasurer: member belongs to actor's tambon; fund belongs to actor's tambon and is not central;
- Admin: may operate across tambons, including central funds;
- member exists and is eligible under the separately approved member-status rule;
- fund exists and `is_active = true`;
- unique pair `(member_id, fund_id)` does not already exist.

Duplicate behavior:
- Existing active pair: return a typed `already_active` conflict/result; do not create another row.
- Existing inactive/ended pair: do not silently insert or silently reactivate. Return `existing_relationship_requires_reactivation` and require the explicit reactivation command.
- A different fund pair is not a duplicate at this database layer. Application duplicate rules remain in the application workflow.

### 3.2 `member_fund_change_status`

Purpose: suspend/inactivate or end a relationship while preserving its identity.

Inputs: relationship id, expected current status, target status, effective date, reason, idempotency key.

Required checks:
- lock the relationship row (`SELECT ... FOR UPDATE`) before validating the expected status;
- re-check actor scope against the linked member and fund after acquiring the lock;
- allow only explicitly approved transitions; do not accept arbitrary status strings;
- allow closure/end of an existing relationship even if its fund has since become inactive;
- do not permit changing `member_id` or `fund_id` through this command;
- require a reason for terminal/end transitions and record the authenticated actor.

Status vocabulary already present is `active`, `inactive`, `ended`. The exact allowed transition graph, whether `inactive` is temporary suspension, whether `ended` is terminal, and effective-date rules require business-owner confirmation before coding.

### 3.3 `member_fund_reactivate`

Purpose: re-use the existing unique relationship row after an ended/inactive period.

Required checks:
- lock existing pair and verify expected current status;
- member and fund still exist;
- target fund is active;
- actor scope is valid at execution time;
- update the existing row; never insert a second row for the same pair;
- record the new effective joined/rejoin date and reason without erasing prior history.

Current table shape has only one `joined_at` and no prior-period history. Before implementation, decide whether to add a separate append-only relationship-event/history table or rely on audit events for previous periods. Audit events are not a substitute for a queryable business history timeline.

### 3.4 `member_fund_correct_identity`

Purpose: exceptional Admin correction of a wrong member/fund association.

Requirements:
- Admin only, active profile, reason length/format rules, expected old member id and fund id for optimistic concurrency;
- row lock and verify expected old identity;
- validate target member/fund existence, target fund active state if relationship remains active, and uniqueness of target pair;
- no caller-settable GUC, session flag, secret, or caller-supplied actor id as the authorization mechanism;
- ordinary UPDATE must not be able to change identity fields, even for Admin;
- privileged command execution must be distinguishable from an ordinary authenticated UPDATE by a database-enforced boundary that is not user-settable. Prove this in disposable PostgreSQL under the actual function-owner and API role model before implementation;
- write a row-level audit event and a reason-bearing correction command event in the same transaction, using the established global audit-chain locking protocol. If either event fails, roll back the correction;
- if moving to a pair that already exists, return a conflict and require a separately reviewed merge/reconciliation process; never merge histories implicitly.

Do not reuse or deploy the current V101.55 implementation until the V101.56 P0 findings are resolved.

## 4. Beneficiary lifecycle commands

### 4.1 Data-model decision required

The current beneficiary table has no status or end date. A safe replacement workflow needs a queryable way to distinguish current beneficiaries from former beneficiaries and to retain the original record. Candidate design is additive: lifecycle status, effective-from/effective-to dates, and a self-reference to the superseding beneficiary record. This is a proposal only; exact column names, status vocabulary, and whether replacement is a new row require approval.

Do not overwrite the old beneficiary row with the new person's details. Do not delete the old beneficiary as a normal replacement operation.

### 4.2 `beneficiary_add`

Purpose: add a beneficiary to a member.

Required checks:
- active authenticated profile;
- Admin, or Registrar with `members.create`/the approved beneficiary-management permission and member in same tambon;
- member exists and is within actor scope;
- validate required name and relationship fields; validate age range; preserve ID-card encryption/hash/last-four handling and never expose ciphertext to clients;
- enforce an approved duplicate policy without using plaintext ID-card values in logs;
- create row and audit event atomically.

### 4.3 `beneficiary_update_details`

Purpose: correct non-identity details such as phone or relationship label.

Requirements:
- Admin or same-tambon Registrar;
- lock row and re-check member scope;
- field allowlist only; member_id immutable;
- reason required for sensitive identity-field correction;
- audit changed field names, not decrypted ID-card data or full sensitive payload;
- if a person's identity is actually different, use replacement/correction rather than silently overwriting the record.

### 4.4 `beneficiary_replace` and `beneficiary_end`

Purpose: preserve history when a beneficiary is replaced or no longer applies.

Requirements:
- use a new beneficiary row for a replacement, linked to the previous row if the data model is approved;
- end the old row with effective date and reason; do not delete it;
- ensure only one current beneficiary record exists where the business rule requires uniqueness;
- lock the member/beneficiary scope so concurrent replacements cannot create multiple current rows;
- write both old-row lifecycle change and new-row insert in one transaction with actor attribution and audit;
- never cascade-delete beneficiary history during routine member lifecycle operations.

## 5. Database privilege and trigger design

- Revoke broad table-level UPDATE/DELETE from `authenticated` for protected tables. Grant only the minimum read and command execution capabilities needed by the application.
- Do not assume RLS alone blocks column reassignment. Combine table/column grants, RLS, immutable-identity enforcement, and dedicated commands.
- A trigger function definition has no effect until a trigger is attached. Tests must query `pg_trigger` and assert the trigger is enabled and attached to the intended relation.
- Do not use caller-settable custom GUC values as a privileged-command bypass. A custom GUC may be used for non-security metadata only if it cannot alter authorization.
- If using a SECURITY DEFINER command, pin an empty `search_path`, schema-qualify all objects, revoke default PUBLIC/anon execute, grant only authenticated execute, validate actor/profile inside the function, and prove the function owner cannot be impersonated by authenticated callers.
- Prefer one transaction-local command path with database-enforced owner/role separation. Do not rely on undocumented `current_user` behavior; test it in the actual PostgreSQL role model.
- Reuse the established audit chain writer/lock protocol rather than hand-implementing a second incompatible chain. A reason-bearing command event may be appended only under the same transaction and lock protocol.
- Audit must fail closed for these human lifecycle commands if `auth.uid()` is null.
- Direct PostgREST attempts, not just Edge Function requests, are part of the mandatory test suite.

## 6. Idempotency and concurrency

- Use a dedicated command ledger or equivalent unique constraint keyed by authenticated actor + command name + idempotency key.
- Store a canonical payload hash. Same key/same payload replays the original response; same key/different payload returns conflict.
- Lock the target relationship/beneficiary/member rows in a deterministic order to avoid deadlocks.
- Enforce uniqueness in the database for current relationships/beneficiary states; do not rely on a prior SELECT alone.
- Concurrent duplicate add, reactivation, end, and replacement attempts must produce one committed outcome and deterministic replay/conflict responses.
- A business mutation and its command result/audit must share a transaction. Do not use the existing two-request Sync ledger pattern as a substitute for atomic business audit.

## 7. Required tests before any migration

### Member-fund
- Admin can add valid member/fund relationship across tambons; Treasurer can add only same-tambon non-central relationship with effective permission.
- Inactive fund blocks new link and reactivation for all roles.
- Existing link can be ended after fund deactivation.
- Duplicate pair does not create another row; reactivation reuses the same row.
- Identity fields cannot be updated through direct PostgREST by Admin or Treasurer.
- Caller-set custom GUC cannot authorize identity mutation.
- Treasurer cannot act across tambons or on central funds.
- Ordinary hard DELETE is denied for Admin and Treasurer.
- Admin correction works only through the approved dedicated command, with reason and optimistic identity checks.
- Failed audit append rolls back business mutation and idempotency result.
- Concurrent commands do not duplicate relationships or fork the audit chain.

### Beneficiary
- Admin and same-tambon Registrar can add/update within their scope; cross-tambon Registrar is denied.
- Member and unrelated roles cannot enumerate or mutate beneficiary PII.
- Member identity key is immutable in ordinary update.
- Replacement retains old beneficiary and links new beneficiary to prior history.
- Concurrent replacement cannot create two current records.
- No ordinary DELETE or parent-member cascade removes beneficiary history.
- Audit contains actor, entity, changed field names, reason where required, and no plaintext sensitive identity values.

### General
- Trigger existence/enabled state is asserted from PostgreSQL catalogs.
- Test transaction rollback for business row, audit row, and idempotency row together.
- Test under real `authenticated` role and JWT claim simulation in disposable PostgreSQL; do not use superuser-only tests as proof of RLS behavior.
- Test service-role/background writer paths separately and require verified initiating actor or reject the write.
- Run no tests against Production.

## 8. Unresolved business decisions — do not guess

1. Does `inactive` mean temporary suspension, and can it be reactivated? Is `ended` terminal or can a member rejoin the same fund?
2. Should a rejoin create a separate period-history row/table, or is an audit-backed history timeline sufficient for operational reports?
3. What is the approved member eligibility rule for joining a fund (member_status values and any application approval dependency)?
4. Which beneficiary fields are mandatory, and what exact replacement/effective-date behavior should appear on the official form and reports?
5. Should beneficiary replacement require a reason in every case, or only corrections to identity-sensitive fields?
6. Does Admin identity correction require a second-person approval, or is actor + reason + immutable audit sufficient?

Until these are answered, implement no production migration and do not invent form fields or business semantics.

## 9. Release boundary

Branch-only documentation. The current generic Sync containment remains in place in source. No Merge, Preview, Deploy, Production database mutation, real-data write, or paid Staging environment is authorized.