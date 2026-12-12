# V99 document authorization test matrix

Date: 2026-12-12
Branch: `v99-neon-phase1-preview`
Status: test specification only. This file does not assert that Production RLS currently passes these cases.

## Purpose

Define the minimum isolated-Staging authorization matrix before any document access rollout. Run only with synthetic users, synthetic records, and synthetic Storage objects. Never use real member documents for negative tests.

## Role and scope matrix

| Role | Same-tambon document | Other-tambon document | Own-member document | Required checks |
|---|---|---|---|---|
| admin | Allow when active and explicitly authorized by the final policy | Allow when active and explicitly authorized | Not applicable | inactive profile denied; explicit deny behavior documented |
| executive | Allow when active and explicitly authorized | Allow when active and explicitly authorized | Not applicable | inactive profile denied; explicit deny behavior documented |
| treasurer | Staging decision required | Deny unless a documented cross-tambon duty grants access | Not applicable | `documents.read` override; upload permission separated from read |
| registrar | Staging decision required | Deny | Not applicable | `documents.read` override; parent-record scope |
| collector | Staging decision required | Deny | Not applicable | `documents.read` override; parent-record scope |
| auditor | Allow when active and explicitly authorized | Allow only if the audit mandate explicitly grants cross-tambon scope | Not applicable | inactive profile denied; read-only behavior |
| member | Deny unrelated member's document | Deny | Allow only when the document is linked to that member and policy permits | another member, missing link, inactive profile |

The terms “explicitly authorized” and “Staging decision required” are intentional: the current policy audit found direct role branches that can bypass some per-account permission overrides. Do not infer final business policy from the current implementation.

## Mandatory negative and boundary cases

1. Inactive profile: deny all staff and member document reads, even if the Auth session is otherwise valid.
2. Explicit `documents.read=false`: deny staff reads unless an approved policy exception is recorded and tested.
3. Explicit `documents.read=true`: grant only within the role's approved scope; it must not grant cross-tambon or unrelated-member access by itself.
4. Same-tambon vs other-tambon: verify both sides for each staff role.
5. Member ownership: own linked document vs another member's document.
6. Parent linkage: document linked to an application, claim, expense, or member must follow the approved parent-record authorization rule.
7. Missing document row and RLS-hidden document: externally indistinguishable not-found result.
8. Wrong bucket, empty path, absolute path, backslash, control character, empty segment, dot segment, and dot-dot segment: reject.
9. Missing legacy mapping, duplicate mapping, malformed token, and missing Storage object: fail closed without revealing identifiers.
10. Signed URL: exact DB-authorized object only; expiry at 120 seconds; no path supplied by caller.
11. Upload vs download: test separately. Read permission must not imply upload, update, or delete permission.
12. Audit: record outcome without raw token, document ID, storage path, member identifier, or signed URL.

## Current known deviations to resolve before Staging sign-off

- The current `v67_documents` SELECT policy has direct admin/executive/auditor role branches and tambon-scoped registrar/treasurer/collector branches that do not consistently require the `documents.read` override.
- The current `docs` Storage SELECT policy is bucket-wide for admin/treasurer/registrar/auditor and is not bound to a visible `v67_documents` row. The new Edge Function does not protect the legacy direct Storage flow until frontend cutover and policy migration are separately approved.
- Executive and collector access differs between document-row RLS and the Storage role allowlist.
- The legacy KV token inventory currently has one token/object pair and zero `v67_documents` rows; the parent record and document type must be resolved before any mapping/backfill.

## Staging execution record

For every case, record: case ID, synthetic user role, active state, tambon, parent record scope, permission override, expected result, actual result, and test run identifier. Store no real personal data or signed URLs in the report.

A Staging pass requires every mandatory case to match the approved expected result. Any mismatch is a blocker; do not deploy or relax policies to make the test pass.
