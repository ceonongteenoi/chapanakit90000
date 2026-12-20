# V101.91 — Payment proof role access matrix

Status: source-derived contract and static tests only. No permission, UI, RLS, Storage, or Production behavior is changed.

## Verified default role permissions

- Admin: wildcard permissions.
- Treasurer: fin.receive, fin.view, documents.read.
- Collector: fin.receive and fin.view; no documents.read default.
- Registrar: documents.read; no fin.receive default.
- Executive: fin.view; no fin.receive or documents.read default.
- Auditor: fin.view and documents.read; no fin.receive default.
- Member: self.view; no payment/document permission default.

The legacy late-proof attachment path checks fin.receive and stores evidence in the legacy payment field p.proof. UI permission keys do not replace server-side authorization. The normalized V67 document RLS rules are a separate system and do not automatically authorize payment proof metadata or Storage objects.

## Role × operation matrix

| Role | Attach late proof | View/download proof | Replace proof | Cross-scope correction |
|---|---|---|---|---|
| Admin | Broad authority | Broad administrative scope | Reason + audit; preserve prior version | Admin only, reason + audit |
| Treasurer | fin.receive; assigned fund/tambon only | Payment-derived scope required | No silent overwrite; explicit authority required | Deny |
| Collector | fin.receive; assigned fund/tambon only | No default documents.read; do not infer read access | Deny unless separately granted and audited | Deny |
| Registrar | No default fin.receive | documents.read alone is not payment-parent authorization | Deny | Deny |
| Executive | No default fin.receive | fin.view alone does not define proof access | Deny | Deny |
| Auditor | No default fin.receive | documents.read does not define payment scope; audit assignment unresolved | Deny | Deny |
| Member | Deny | Own-payment access is not currently approved | Deny | Deny |
| Missing/inactive/unknown | Deny | Deny | Deny | Deny |

This matrix distinguishes observed defaults from operations requiring explicit server-side policy. It does not claim that the current UI or database enforces every proposed denial.

## Required invariants

1. Resolve payment UUID server-side; derive member, fund, tambon, and status from the stored payment row.
2. Never trust client-supplied member/fund/tambon identifiers as authorization inputs.
3. Require an active profile and effective permission at every operation boundary.
4. Apply the same payment-derived scope to metadata reads and Storage downloads.
5. fin.receive must not silently grant broad proof-read, replacement, or deletion authority.
6. Admin retains broad authority, with a mandatory reason and audit for cross-scope correction or destructive lifecycle actions.
7. Non-Admin staff remain within assigned fund and tambon scope; tambon-only checks are insufficient where fund assignments differ.
8. Member access, if enabled later, is limited to their own payment and requires explicit approval.
9. Preserve legacy p.proof display and receipt behavior until a verified migration compatibility period is complete.
10. Replacement must preserve the prior evidence version and audit trail.

## Unresolved decisions

- Whether Collector should view/download proofs they attach, or only Treasurer.
- Whether Auditor is global across all four tambons/funds or assignment-scoped.
- Whether Member self-service proof viewing is enabled.
- Which role may request, approve, and execute supersession.
- Whether Admin object deletion is ever permitted and what retention exception process applies.

Do not encode defaults for these decisions in a Production migration.

## Verification required before implementation

Use synthetic users, payments, and files in an approved disposable Supabase-compatible environment with real JWTs. Test every role × operation × assigned/unassigned fund/tambon; true/false/malformed/missing permission overrides; inactive profiles; cross-member/fund/tambon denial; metadata and signed-download parity; void/refund retention; replacement history and audit rollback; legacy proof and receipt compatibility; and upload/finalization reconciliation.

## Safety boundary

Documentation and static source-contract tests only. No SQL, RLS, Storage policy, bucket settings, Edge Function, Auth, secrets, frontend code, Storage objects, or Production data changed. No Vercel Preview or deployment.