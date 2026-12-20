# System Health & Data Integrity Center

## Purpose and operating boundary
The Health Center consolidates operational findings across member data, applications, finance, access control, workflow queues and platform operations. The current interface is a browser-only Sandbox using synthetic fixtures. It is not a live health check and must never label the real system healthy based on fixtures.

## Finding model
A finding should contain: immutable finding ID; detector/rule ID and version; domain; severity; concise description; target reference; fund/tambon scope; detected_at; source watermark or snapshot ID; evidence references; confidence/limitations; owner; status; and resolution reference. Do not copy full national IDs, credentials, or unnecessary personal/financial details into summaries.

## Result semantics
- `open`: actionable finding requiring triage.
- `acknowledged`: assigned to an authorized owner.
- `in_progress`: investigation underway.
- `resolved`: resolution evidence recorded and verified.
- `false_positive`: reviewer reason and evidence required.
- `unknown`: source unavailable, stale, incomplete, or detector failed.
- Severity values: high, medium, low, info. Severity is not a substitute for workflow status.
- A successful scan with zero findings is distinct from a failed or partial scan.
- Every scan reports checked_at, source systems, coverage, time range, data watermark, skipped checks and errors.

## Domain checks
1. Member/application integrity: orphan references, invalid fund links, same-fund duplicate candidates and cross-fund warnings. Never auto-merge or delete.
2. Finance: unmatched references, amount/date mismatches, duplicate posting candidates and reversal inconsistencies. Never change ledger values or auto-reconcile.
3. Access: suspended users with active sessions, missing or overly broad fund/tambon scopes, role-capability conflicts and privileged actions without required audit evidence. Never auto-change roles.
4. Workflow: overdue tasks, unassigned tasks, invalid state transitions and stuck processing. Never auto-approve, reject or close tasks.
5. Platform: backup freshness, restore-test evidence, storage/service availability and scheduled job health. Report Unknown when provider evidence is unavailable.

## Security and data isolation
- Backend performs all scans with service-side scope constraints and least-privilege read-only credentials where possible.
- Client filters are presentation only; backend derives actor and authorized scope from trusted identity.
- Findings and evidence must preserve fund and tambon boundaries.
- Welfare fund remains collection-only; finance checks must not create membership or application workflows.
- Sensitive values are masked; evidence is referenced through protected storage and short-lived access.
- Health Center is read-only. Remediation is routed to the owning domain workflow with its own permissions, reason, version check and append-only audit event.
- Export requires a separate permission and records filters, time range, actor and timestamp.

## Reliability and operations
- Scans are idempotent for a rule version and source watermark.
- Repeated findings are deduplicated by rule/version/target/scope/watermark while retaining detection history.
- Stale source data, partial scans and detector errors must be visible; never convert Unknown into Healthy.
- Findings are not deleted on resolution. Resolution and false-positive decisions append evidence and audit events.
- Alert thresholds and severity mappings are versioned and reviewable.

## Acceptance gate
Before live integration: approve detector inventory and severity policy; verify source coverage and data freshness; implement read-only service access and server-side scope enforcement; test privacy masking and fund isolation; implement immutable finding/audit history; validate scan idempotency and partial-failure semantics; and obtain explicit approval for a separate non-production integration. No Production connection, schedule, remediation or deployment is authorized by this document.
