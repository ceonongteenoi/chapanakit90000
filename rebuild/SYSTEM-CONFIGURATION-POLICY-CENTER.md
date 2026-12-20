# System Configuration & Policy Center Contract

## Purpose and current boundary
The Policy Center is a configuration governance surface. The current interface is a Browser-only Sandbox with synthetic/draft values. It does not persist policy, call Supabase, change Production behavior, or authorize applications or payments.

## Policy domains
- Funeral assistance fund: configurable application windows and eligibility parameters only after source regulations and current approved forms/rules are verified.
- Welfare fund: collection-only. Application submission, review and approval remain disabled until separately approved requirements are documented.
- Duplicate handling: same-fund duplicate application is blocked; cross-fund match produces a warning and review path, not an automatic block.
- Role and scope: server-enforced capabilities and explicit fund/tambon scopes. Client configuration is never authoritative.
- Finance, receipt, approval and data-correction controls: changes require reason, actor, timestamp, version, scope and linked audit events.

## Configuration lifecycle
Use draft → validate → review → approve → publish → monitor → supersede/rollback. Each immutable policy version records author, approver, effective date, reason, source document references, scope and change summary. Proposer must not approve their own high-impact policy change. Publishing requires explicit approval and a deployment/change-control gate.

## Validation and safe defaults
Validate numeric ranges, date ordering, required fields, cross-field dependencies and fund boundaries. Unknown eligibility values remain unset; do not invent age limits, dates, fees, or application conditions. A draft passing format validation is not evidence that it complies with governing rules. Welfare application capabilities remain denied.

## Security and audit
Only authorized Admin capabilities may propose changes. Backend rechecks identity, capability and fund/tambon scope. Record before/after values or a protected diff, reason, actor, timestamp, version, approver and correlation ID. Audit records are append-only. Never expose credentials or unnecessary personal data in policy history.

## Acceptance gate
Before live policy storage or publication, verify source regulations/forms, obtain authorized policy approval, test role separation, fund isolation, rollback, concurrent edits, audit integrity, and end-to-end behavior in an isolated environment. No Production change is authorized by this contract.
