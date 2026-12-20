# V103.01 — Business Decision Register

Status: proposal for owner review. Recommendations below are not approved business rules and must not be implemented against Production until explicitly confirmed.

## 1. Purpose

Turn the unresolved business choices identified by V102.26, V102.27, and the V103 master checklist into a small, reviewable decision register. This is a planning document only.

## 2. Proposed decisions

| ID | Topic | Recommended default | Reason | If not confirmed |
|---|---|---|---|---|
| BD-01 | Payment receipt numbering | Separate sequence per fund and Buddhist year, with a distinct fund prefix; keep payment UUID as the immutable primary identity. | Prevents collisions and makes reconciliation/reporting unambiguous across funds and years. | Do not allocate new normalized receipt numbers. |
| BD-02 | Donation receipt numbering | Separate donation series and namespace from payment receipts. | Donations are a different financial record type and must not collide with payment receipts. | Keep donation receipt allocation unchanged; no new allocator. |
| BD-03 | Legacy receipt history | Preserve every historical receipt number exactly; start the new approved series at its agreed initial counter without renumbering old receipts. | Prevents broken references, printed-receipt mismatches, and audit gaps. | No bulk renumbering or historical rewrite. |
| BD-04 | Collector proof upload | Allow first attachment only for payments in the Collector's assigned scope; deny replacement by default. | Limits accidental alteration while preserving field collection workflow. | Deny Collector upload until scope is implemented and tested. |
| BD-05 | Proof replacement | Treasurer and Admin may request replacement with a mandatory reason; retain the prior version and audit event. Admin cross-scope replacement also requires a reason and explicit audit. | Provides controlled correction without erasing history. | Deny replacement. |
| BD-06 | Member proof visibility | No member self-service proof access in the first release. | Avoids exposing payment documents before identity verification and access policy are proven. | Deny member proof reads. |
| BD-07 | Auditor / oversight access | Read-only access only within explicitly assigned fund/tambon scope; no upload, replace, quarantine, or delete. | Separates oversight from operational control. | Deny access until a scope matrix is approved. |
| BD-08 | Proof after void/refund | Retain the asset and association history; remove ordinary operational read access; allow only explicitly authorized Admin/Auditor review with audit logging. | Preserves evidence and supports dispute/audit review. | Retain records; deny ordinary reads. |
| BD-09 | Welfare fund workflow | Keep Lat Bua Khao welfare fund collection-only; do not add member application/eligibility workflow unless separately approved. | Matches the currently stated business process. | Collection-only remains the rule. |

## 3. Important implementation constraints

- A receipt number is a human-facing identifier, never the payment primary key.
- Allocation must be server-side, atomic under concurrency, and idempotent on retries.
- Uniqueness constraints must match the approved scope (fund + Buddhist year + series/prefix).
- Historical receipt numbers must remain unchanged.
- Shared proof files and per-payment proof associations are separate concepts. One shared asset may be associated with multiple payments only when the business workflow explicitly authorizes each association.
- Removing or replacing one association must not delete or mutate a shared asset still referenced elsewhere.
- Donation records and payment records remain separate namespaces.
- Client-supplied role, fund, tambon, member, storage path, filename, and MIME metadata are never authorization authority.
- Admin authority remains comprehensive, but sensitive cross-scope actions must be reason-bearing and auditable.

## 4. Decisions required from the business owner

Please review BD-01 through BD-09. A decision can be:
- **Accept** — approve the recommended default.
- **Change** — provide the required alternative.
- **Defer** — keep the safe deny-by-default behavior described above.

No database schema, RLS policy, Storage policy, Edge Function, Auth configuration, receipt allocator, proof lifecycle, or Production data is changed by accepting this planning document alone. Implementation requires a separate reviewed technical proposal and disposable-environment tests.

## 5. Next execution sequence after decisions

1. Freeze the approved numbering and proof-permission matrix.
2. Produce a schema/API proposal with forward and rollback plans.
3. Implement the receipt allocator and legacy crosswalk only in a verified disposable environment.
4. Implement proof upload/read/replace lifecycle only in a verified disposable environment.
5. Run role, scope, concurrency, idempotency, audit-atomicity, Storage, and regression tests.
6. Present evidence and exact changes for a separate approval before any Production action.

## 6. Safety and release status

- Documentation only.
- No runtime application code changed.
- No SQL or migration executed.
- No Supabase project, Production data, RLS, Storage, Edge Function, Auth, or secrets changed.
- No Vercel Preview, deployment, or Production operation performed.
- No merge is requested or authorized by this document.
- All recommended defaults remain proposals until the business owner confirms them.
