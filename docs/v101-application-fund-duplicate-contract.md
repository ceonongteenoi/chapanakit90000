# V101.23 — Fund-Aware Application & Duplicate Detection Contract

## Status and release boundary

Repository-only contract and static tests. This PR does not alter live schema, RLS, Auth, Edge Functions, frontend behavior, member data, or application data.

No Supabase writes/migrations, no Edge Function deployment, no paid resources, no Vercel Preview, no Production deployment, and no merge.

## Verified source baseline

- `public.v67_applications` currently has `applicant_member_id`, `applicant_data`, `tambon_id`, status and application metadata, but no normalized `fund_id`.
- `v70-sync` application insert/update allowlists do not include `fund_id`.
- `v70-sync` application insert stamps `created_by` and `updated_by`, but the current payload contract does not bind the application to a fund.
- The frontend's `v70SyncRequest` client allowlist does not include application writes; application writes must remain disabled until a new secure command path is reviewed.
- Existing integration notes state that `applicant_member_id` may be null before a new applicant becomes a member and that `applicant_data` must be allowlisted.
- Existing data-integrity rules distinguish same-fund duplicate membership from cross-fund relationships, but that does not by itself implement an application duplicate guard.

## Historical HTML prototype caution

The Library contains older HTML prototype files with in-code F1–F5 fund entries. Those entries are not sufficient evidence for a production application-to-fund mapping. In particular, a later V99 prototype explicitly says the welfare fund's dedicated application form was not connected. Treat these records as historical UI/sample configuration only until reconciled against the actual approved application forms and current fund register. Never use the prototype IDs or names as a production backfill source.

## Source-register inspection

The Library workbook `ทะเบียน สมาชิกกลุ่มฌาปนกิจ 4 ตำบล (27).xlsx` has register columns for member number, name, national ID, beneficiary, application date, status, line, representative and notes; it does not expose a normalized fund identifier column. The separate `กลุ่มฌาปนกิจ 4 ตำ.xlsx` workbook has a legacy person/member register (Code, IdCard, name fields, status, successor/relationship, phone, leader, agent and register date) and likewise no explicit fund_id column in the inspected header.

Consequences:
- These workbooks support person/member reconciliation, but cannot by themselves prove which fund an application belongs to.
- Do not infer fund_id from the member number prefix, leader, agent, line, or tambon.
- A source register/form with an explicit fund name or approved mapping is still required before backfilling applications or member-fund relationships.
- Treat national ID and beneficiary data in these workbooks as sensitive; never copy them into PR text, logs, test fixtures, or browser state.

## Business rules to preserve

1. A person cannot submit a second active application to the same fund.
2. A person may apply to a different eligible fund; show a warning rather than block.
3. Existing membership in another fund is not a duplicate application.
4. Welfare fund is collection-only. It must not appear as an application target or create application/member-fund rows.
5. Existing application headings, order, original application document layout and field meanings remain unchanged. This contract concerns backend identity and fund linkage only.

## Proposed normalized application identity

### Fund linkage

Add a normalized `fund_id` foreign key to `v67_applications` in a future reviewed migration.

- New submitted applications must have a valid active `fund_id`.
- The fund must be an approved application-eligible fund; collection-only welfare funds are rejected.
- The server derives/validates the fund's permitted tambon coverage. Do not trust a browser-supplied `tambon_id` or infer fund identity from display text.
- Do not add a NOT NULL constraint until every legacy application has been reconciled to a verified fund. Unmapped legacy rows remain visible to authorized reconciliation tools and cannot be silently assigned.
- New draft rows may be incomplete only if draft ownership, retention and PII rules are separately secured. A draft must not count as a submitted application.

### Stable subject identity

The duplicate guard must work both when `applicant_member_id` is known and when the applicant is not yet a member.

Preferred future contract:

- Derive a keyed HMAC identity token on a trusted server using the normalized national ID input and a secret held only in server secrets. Do not use a plain unsalted SHA hash for a low-entropy national ID.
- Store the token in a dedicated private column such as `applicant_identity_hmac`; never include it in ordinary SELECT projections, API responses, logs, audit metadata, browser state, or localStorage.
- Never send the full ID-card number to the browser for duplicate checking. The trusted endpoint receives the value only over authenticated TLS, validates it, derives the HMAC, and discards the raw value.
- For existing members, resolve the canonical member identity server-side and derive the same HMAC from the protected canonical identity. Do not trust a client-supplied member ID as proof of identity.
- Keep `applicant_member_id` as a relationship to the canonical member row when appropriate; it is not a substitute for identity matching on new applicants.
- Define key version and rotation/migration handling before production use. A key rotation must not silently make the same person appear to be a new applicant.

If an approved secure HMAC source cannot be established, the application submission path stays disabled. Do not fall back to plain hash, last-four digits, name/date-of-birth matching, or browser-only matching.

## Duplicate semantics

### Blocking statuses

Proposed blocking set: `submitted`, `under_review`, `approved`.

- `draft` does not block a second submission until submitted; drafts still need owner-only visibility, expiry and rate limiting.
- `rejected` and `cancelled` do not block a new application. A resubmission must create a new auditable application record or use an explicitly approved resubmission workflow; never erase the old decision.
- A status transition into a blocking status must run the same duplicate check as initial submission.
- Approved applications continue to block a duplicate application in that fund; membership activation is a separate audited workflow.

This status set is a proposed default and must be confirmed against the actual application rules before migration.

### Same-fund block

Block when another application for the same normalized person and same `fund_id` is in a blocking status.

Use both:
- canonical `applicant_member_id` matching when present; and
- private `applicant_identity_hmac` matching for identity continuity, including applications created before a member row exists.

A trusted database command must lock the relevant identity/fund key, check duplicates, and write the application in one transaction. Partial unique indexes for blocking statuses are the final concurrency guard. The unique-violation response must be converted to a stable duplicate conflict, not a generic server error.

### Cross-fund warning

When the person has a blocking application or membership relationship in a different fund:
- allow submission if the target fund is eligible;
- return only a minimal warning such as `other_fund_relationship_exists: true`;
- do not reveal another fund's application details, status, payment history, or sensitive data unless the caller independently has permission to read those records.

A cross-fund match is never converted into a same-fund block.

## Required server command

A future `submit_application` command should:

1. Derive actor from `auth.uid()`; require active profile and effective `applications.create` permission.
2. Validate application-eligible fund, active state, and server-side fund/tambon scope.
3. Validate the original form payload against an explicit field allowlist; do not accept arbitrary `applicant_data` JSON.
4. Resolve canonical member identity if present; derive the private identity HMAC on the server.
5. Acquire a transaction-scoped lock for the identity/fund pair.
6. Check same-fund blocking applications and return a duplicate conflict if found.
7. Check cross-fund relationships and compute a minimal warning without leaking records.
8. Insert the application, normalized `fund_id`, identity token, audit event, and idempotency result in the same database transaction.
9. Return a minimized response; never return the HMAC or full identity number.
10. Reuse the same idempotency key for retries. Do not create a new key after an indeterminate result; reconcile the original command.

No application insert/update should be exposed through generic CRUD or the current generic `v70-sync` path until it enforces this full contract.

## Required RLS and privacy boundaries

- Admin retains cross-tambon authority subject to audit.
- Registrar can create/read applications only within the approved assigned scope and effective permission.
- Treasurer, Collector, Executive, Auditor and Member do not gain application write permission through this change.
- Read DTOs are role/purpose-specific; ordinary lists must not expose `applicant_data` wholesale, full ID numbers, HMAC tokens or document paths.
- Cross-fund warning must be a boolean/minimal enum, not a joined data dump.
- Do not persist full application PII to browser localStorage.
- Welfare fund must be rejected by the server as an application target.

## Legacy reconciliation

Before enforcing `fund_id` or unique guards:
- inventory every legacy application;
- map only from verifiable source evidence (original application register, form, explicit import mapping);
- quarantine ambiguous/unmapped rows for authorized human review;
- do not infer a fund from tambon alone;
- do not backfill HMAC from data that is unavailable or unverified;
- record reconciliation actor, source and timestamp;
- do not rewrite historical application status or renumber historical records.

## Required test matrix

- Same person + same fund + submitted/under_review/approved => blocked.
- Same person + different eligible fund => allowed with minimal warning.
- Same person already a member in another fund => allowed with warning, not blocked.
- Same person + same fund but applicant_member_id null on one record => HMAC still catches duplicate.
- Same person represented by member ID and HMAC across two records => duplicate blocked.
- Different people in same fund => allowed.
- Rejected/cancelled application does not block a new application, subject to approved resubmission rules.
- Draft does not block submission, but is private and expires under policy.
- Concurrent submissions for same identity/fund => at most one blocking application.
- Inactive or collection-only welfare fund => rejected as application target.
- Missing/unverified fund_id on legacy row => quarantined; never auto-inferred.
- Cross-fund warning reveals no other applicant's PII or application details.
- Registrar outside assigned tambon/fund scope => denied.
- Admin cross-tambon action => allowed and audited.
- HMAC token never appears in API response, ordinary read projection, logs, browser storage or audit metadata.

## Release gate

Do not create a schema migration or enable application writes until:
- business owner confirms the blocking status set and resubmission behavior;
- the actual form-to-fund mapping is verified for every application type;
- secure HMAC key management and rotation are designed;
- legacy applications are reconciled without guessing;
- the fund eligibility/scope rules and role matrix are approved;
- transaction, idempotency, RLS and privacy integration tests pass on an isolated Staging project with synthetic data.

Production application writes remain disabled.
