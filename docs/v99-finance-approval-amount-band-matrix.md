# V99 Finance Approval Amount-Band Matrix — Draft

## Purpose
Create a validation contract for the approval amount bands before any real finance workflow is connected. This is Preview-only and does not authorize, approve, post, receipt, or pay transactions.

## Matrix coverage
The draft has four independent matrices:
- ฌาปนกิจ 4 ตำบล — รายรับ
- ฌาปนกิจ 4 ตำบล — รายจ่าย
- กองทุนสวัสดิการลาดบัวขาว — รายรับ
- กองทุนสวัสดิการลาดบัวขาว — รายจ่าย

Each starts with an empty `bands` array and `needs_confirmation`. No monetary thresholds, approver counts, or roles are preselected.

## Band semantics
- `minAmount` is inclusive, in whole Thai baht.
- `maxAmount` is exclusive; `null` means no upper limit.
- The first band must start at 0.
- Bands must be contiguous and non-overlapping.
- The final band must have `maxAmount: null`.
- Every band requires an explicit positive `finalApproverCount` and one or more distinct `finalApproverRoles`.

These are structural validation rules only. They do not determine which role is legally or organizationally authorized.

## Readiness
`getFinanceApprovalMatrixReadiness()` remains false until all four fund/type matrices are explicitly marked confirmed and each has a valid band configuration. The existing policy decision register remains separate; both readiness checks must pass before a future integration design can be considered complete.

## Security and production boundary
This module is not imported by Production code. It has no database access and cannot mutate records. No Supabase schema, RLS, RPC, Edge Function, ledger, receipt, payout, or Production deployment is changed.
