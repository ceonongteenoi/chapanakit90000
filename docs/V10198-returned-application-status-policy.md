# V101.98 — Returned Application Status Policy

## Scope and safety boundary

This is a repository-only policy clarification. It does not modify the live Supabase schema, Auth, RLS, Edge Functions, frontend behavior, member/application rows, or production settings. No migration, deployment, Preview, or production change is included.

## Verified legacy application inventory

A read-only aggregate inspection of the legacy `public.kv` store found:

- 460 legacy member rows.
- 48 legacy application records.
- All 48 application records contain at least one legacy fund reference.
- The application records contain 58 total fund references across their `funds` arrays. These are fund-reference occurrences, not 58 separate applications.
- Grouped fund-reference counts: F1 = 48, F2 = 6, F3 = 4. These counts can overlap because one application record may reference more than one fund; they must not be added and described as unique application records.
- Application status counts: `pending` = 18, `approved` = 20, `returned` = 2, `draft` = 4, `rejected` = 2, `withdrawn` = 2.
- All 48 application records had a normalized 13-digit ID-card value in the aggregate validation.

Only aggregate counts are recorded here. No names, ID-card numbers, or other applicant data are included.

## Provisional status semantics

Until the business owner confirms the formal resubmission policy, use the conservative rule below for duplicate-prevention design and tests:

| Legacy status | Provisional same-fund blocking behavior | Rationale |
|---|---|---|
| `pending` | Block | Application is awaiting a decision. |
| `approved` | Block | Approval remains an active relationship; membership activation is separate. |
| `returned` | Block | Application is returned for correction and remains an unresolved application, not a final rejection. |
| `draft` | Do not block | Draft has not been submitted; it must remain private and subject to expiry/rate limits. |
| `rejected` | Do not block | Final negative decision; any resubmission must retain the original audit history. |
| `withdrawn` | Do not block | Applicant withdrew the application; a new submission may be allowed under policy. |

The normalized V67 status values must be mapped explicitly from legacy values. Do not assume that legacy `pending` is identical to `submitted` or `under_review` without reviewing the application's transition logic.

This is a safe provisional default, not a claim that the association has approved every resubmission scenario. If the business owner later confirms that `returned` applications may be replaced by a new application, the transition must still be audited and must not erase the prior application.

## Required test additions before implementation

1. Same person + same fund + `returned` => blocked.
2. Same person + same fund + `withdrawn` => does not block, subject to the approved resubmission workflow.
3. Same person + same fund + `rejected` => does not block, with prior decision retained.
4. Same person + different eligible fund + any blocking status => allowed with a minimal cross-fund warning.
5. Legacy status mapping is explicit and rejects unknown status values for automatic migration.
6. Legacy fund mapping remains quarantined unless supported by verifiable source evidence. A legacy fund code is preserved as source evidence but must not be guessed into a normalized fund UUID without a reviewed mapping.

## Remaining release gates

- Verify the exact F1/F2/F3 application definitions against approved original forms and current fund register. F5 welfare collection-only remains excluded from application logic.
- Verify which legacy application statuses correspond to each V67 status.
- Establish the server-only keyed HMAC identity service and rotation procedure.
- Implement a transactional, idempotent submission command with same-fund concurrency protection.
- Run synthetic integration tests for RLS, scope, duplicate blocking, cross-fund warning privacy, audit chain, and concurrent submissions.
- Reconcile historical applications before enforcing non-null normalized fund linkage.

Production application writes remain disabled until these gates pass.
