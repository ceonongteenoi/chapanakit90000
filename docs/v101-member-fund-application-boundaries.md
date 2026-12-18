# V101.21 — Member / Fund / Application Boundary Audit

## Status and safety

Repository-only audit. This document does not change business data, schema, RLS, Auth, Storage, Edge Functions, frontend behavior, or deployments.

No Supabase writes, no paid resources, no Vercel Preview, no Production deployment, and no merge.

## Confirmed schema facts

1. `v67_members.id_card_hash` is unique. The intended data model is one canonical person row, with membership in each fund represented separately.
2. `v67_member_funds` has `UNIQUE(member_id, fund_id)`. This blocks a second relationship row for the same person and same fund, while allowing a separate relationship for another fund.
3. The relationship row has `status` values `active`, `inactive`, and `ended`, plus `joined_at`. The unique constraint is lifetime uniqueness: it does not permit a second row for the same pair after an earlier row is ended. Rejoining must therefore reactivate/update the existing row or require a deliberate historical-membership model change.
4. `v67_applications` has `applicant_member_id`, `applicant_data`, `tambon_id`, status and application identifiers, but no normalized `fund_id` column in the inspected core schema.
5. The current `v70-sync` application insert allowlist also has no `fund_id`. The application transport is deliberately denied by the frontend pending a secure, minimized applicant-data contract.
6. The current welfare fund is collection-only. Do not create welfare application or membership workflows by inference.

## Required business rule mapping

| Scenario | Required behavior |
|---|---|
| Same person applies to / is already a member of the same fund | Block duplicate application or duplicate active membership, with a clear explanation |
| Same person applies to a different eligible fund | Allow the independent application, but show a cross-fund warning |
| Same person is already a member in another fund | Do not treat this as a duplicate in the selected fund |
| Same person has an ended/inactive relationship in the selected fund | Require an explicit rejoin/reactivation policy; do not silently create a second link |
| Welfare collection | Keep separate from membership/application eligibility until the owner approves a real application workflow |

The application rule must be evaluated against a stable person identity and a verified fund identity, not a display name, phone number, or browser-only state. The full national ID must not be sent to the browser merely to perform duplicate checks. Use the existing protected identity matching path and return only a minimal result such as same-fund conflict / cross-fund warning.

## Gaps and risks found

### A. Applications cannot be reliably deduplicated by fund yet

The normalized application row does not carry a `fund_id`. The fund may be embedded in `applicant_data` or held only in the old browser model, but no authoritative, typed contract was verified in the inspected schema and sync allowlist.

Consequences:
- A database-level unique constraint for `(person, fund)` applications cannot be designed safely yet.
- Cross-fund warning logic cannot rely on a stable normalized key.
- Do not add a guessed JSON path or infer fund from tambon. The central 4-tambon fund and supplementary funds are distinct concepts; tambon is not a substitute for fund identity.

Required design decision: introduce a normalized, authoritative fund reference for an application (for example, a reviewed `fund_id` column or a dedicated application-fund relation) and define which application statuses count as an open duplicate. Do this only after mapping existing application records and confirming the actual application forms.

### B. Membership relationship uniqueness exists, but rejoin semantics are unresolved

The unique constraint on `(member_id, fund_id)` prevents duplicate relationship rows, including after status becomes `ended`. A rejoin should update the existing relationship under an audited, authorized workflow unless the organization explicitly adopts a separate membership-period table.

Do not drop the unique constraint or create a second row as a quick fix.

### C. Current integrity scanner treats every relationship status as membership

The current helper checks only whether a matching `fundId` exists; it does not require `status === 'active'`. It is used when checking fund membership for due/levy payments and claims.

This can make an `inactive` or `ended` link appear equivalent to an active membership during diagnostics. However, historical payments and claims may legitimately relate to a member's membership at the time of the event. A simple active-only replacement could incorrectly flag valid history.

Required design decision: define effective membership by event date and status history. Until then, do not use this scanner result as an authorization decision or automatically block historical records.

### D. Member-fund RLS currently lacks fund/tambon isolation for Treasurer writes

The migration `20261129155754_v67_member_funds_policy_tuning.sql` replaces the original broad policy with three policies, but all three remain role-only:
- INSERT: `app_role` is Admin or Treasurer.
- UPDATE: old and new row checks require only Admin or Treasurer.
- DELETE: `app_role` is Admin or Treasurer.

These policies do not check `members.tambon_id`, `funds.tambon_id`, `funds.is_central`, or an effective permission such as `members.update`. Since these are permissive RLS policies, the current policy definitions do not themselves isolate Treasurer writes to their assigned tambon/funds. This is a confirmed policy-definition gap, not merely an unknown.

Do not enable member-fund writes for operational use until a reviewed replacement policy or atomic database command verifies both the member's tambon and the selected fund's allowed scope. Admin's cross-tambon authority can remain broad, subject to audit.

## Target validation sequence

1. Resolve application-to-fund identity and the statuses that count as an open duplicate.
2. Define rejoin behavior for `inactive` and `ended` relationships.
3. Define event-date membership eligibility for historical dues and claims.
4. Verify same-fund and cross-fund checks inside the database transaction, not only in the browser.
5. Use a stable identity key without exposing full ID-card numbers to the client.
6. Enforce fund/tambon/role scope in the database command and RLS.
7. Add real PostgreSQL tests for same-fund block, cross-fund warning, concurrent duplicate submissions, ended-member rejoin, and cross-tambon access.
8. Keep welfare fund collection-only until explicitly approved.

## Release gate

This is an audit, not a remediation. No migration or code path is authorized by this PR. Production membership and application writes remain disabled until identity matching, fund binding, duplicate handling, RLS scope, and atomic transaction tests pass.
