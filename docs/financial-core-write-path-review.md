# Financial Core Write-Path Review

Captured: 2026-12-16
Branch: `fix/admin-intelligence-content-range-semantics`
Scope: read-only Production catalog inspection and branch-only implementation planning.

## Verified Production facts

- `v70-sync` is ACTIVE at version 7 with JWT verification enabled.
- `v70_sync_operations` has a unique `(user_id, operation_key)` constraint and its current CHECK constraint already includes `application`. The Production migration ledger includes `20261214074022 / v10049_allow_application_sync_entity`.
- The deployed Edge Function has mappings for application, payment, expense, donation, and other normalized entities.
- The frontend transport deliberately does not allow `application`; keep that deny until applicant data is minimized and sensitive fields/files have a reviewed secure handling path.
- The Edge Function currently inserts the idempotency ledger row using the service-role client, then performs the business-table write using a user-token client, then finalizes the ledger with another service-role request. These are separate HTTP/database transactions, not one atomic transaction. A successful business write followed by a failed ledger finalization can leave an uncertain/pending operation.
- The payment insert mapping accepts caller-supplied `receipt_no`; it does not allocate the receipt number inside the database transaction.
- Production currently enforces `UNIQUE(receipt_no)` on `v67_payments` globally. This conflicts with the agreed per-fund/per-group receipt sequence reset.
- `v70_sync_operations` has an explicit deny-all RLS policy for `anon` and `authenticated`; preserve that boundary. The current Edge Function uses the service-role client for the ledger.
- Payment and expense writes have audit triggers. The audit trigger uses a transaction-scoped advisory lock and hashes each event; financial write changes must preserve those triggers and must not create a client-side audit bypass.
- Existing payment policies scope writes through the member's tambon and the selected fund's central/tambon relationship. Any replacement write path must preserve equivalent authorization and permission checks.

## Required architecture before enabling financial writes

1. Use one database transaction for operation-key reservation, receipt allocation, payment/expense write, and operation result finalization. A retry must return the original result; the same key with a different payload hash must return a conflict.
2. Do not use a sequence generated in the browser or accept a final receipt number from an untrusted client. Allocate under a transaction-safe counter keyed by the agreed receipt scope.
3. Confirm the exact receipt scope from the live fund/group model before schema design. The working target is a separate sequence per fund/group, starting at 0001, with no historical renumbering. Decide whether donations share the same sequence as payments or use a separate document series.
4. Keep `v70_sync_operations` inaccessible to browser roles. The server-side entry point must authenticate the JWT, resolve the active profile, enforce the same role/permission/tambon/fund/member boundaries, and call a narrowly scoped database routine. Do not expose a service-role key or create a permissive public SECURITY DEFINER endpoint.
5. Preserve immutable audit history. Corrections should be explicit void/refund/reversal transactions with reason and actor, not hard deletes or silent edits to settled rows.
6. Keep the existing read-only V67 adapter as the only production data path until the atomic write path has been tested in isolated staging.

## Required tests

- Two concurrent requests for the same fund cannot receive the same receipt number.
- Two different funds can both start at 0001.
- A retry with the same actor/key/payload returns the original payment and receipt.
- Reusing an operation key with a different payload is rejected.
- A failure at any point rolls back the payment, receipt counter, and ledger reservation together.
- A successful payment and its audit event commit together.
- A user cannot write outside their allowed tambon/fund or without the matching permission.
- A pending payment does not receive a settled receipt; void/refund does not count as income.
- Existing receipts are not renumbered.
- Verify all four tambons and the admin, executive, treasurer, registrar, collector, auditor, and member roles with positive and negative tests.

## Release gates

- No Production DDL, RLS, grants, Auth changes, Edge Function deployment, or business-data writes from this review.
- No Preview until the branch checks pass and the visual/build quota issue is resolved.
- No Merge or Deploy without explicit owner approval.
