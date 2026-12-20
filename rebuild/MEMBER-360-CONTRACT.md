# Member 360° Profile & Relationship Contract

## Purpose
Provide an auditable, permission-scoped view of a member's relationships to fund memberships, applications, verified financial transactions, documents, and operational events. The Sandbox UI is illustrative only and contains synthetic fixtures.

## Identity and relationship model
- Use immutable internal `member_id` as the canonical identity. Names, national ID values, phone numbers, and addresses are not join keys.
- Model `Member`, `FundMembership`, `Application`, `LedgerTransaction`, `DocumentMetadata`, and `AuditEvent` as separate domain records.
- A member may have multiple fund memberships and applications. Use explicit foreign keys and preserve fund scope on every fund-scoped record.
- Deduplicate people by verified identity-resolution workflow; never auto-merge records solely because names or contact details match.
- Same-fund duplicate application policy remains block; cross-fund duplicates remain warning-only according to the approved business rule.
- Welfare fund remains collection-only: no application or review workflow may appear.

## Member 360° sections
1. Member identity summary: only fields approved from original register/application source inventory.
2. Fund memberships: separate status and scope per fund; do not collapse distinct memberships into one status.
3. Applications: distinct application IDs, fund, status, key dates, and links to permitted detail views.
4. Financial history: read-only ledger projection, grouped by fund and currency; include only posted/verified transactions in confirmed totals. Pending and reversed entries remain separately visible.
5. Documents: metadata, document type, verification status, storage reference, and access decision. Store binaries in private storage; issue short-lived signed URLs only after server authorization.
6. Timeline: server-generated events with actor, timestamp, action, target, scope, outcome, and reason where required. Do not synthesize an Audit Log from client state.
7. Data quality: duplicate candidates, missing required source fields, and unresolved links shown as review tasks, never silently corrected.

## Authorization and privacy
- Backend must authorize every read by authenticated identity, role, fund scope, tambon scope, and record-level relationship.
- Admin may access all operational records, with sensitive access and exports audited.
- Member role is self-only and must not enumerate other members.
- Staff scopes must be explicit; client filters are not authorization.
- Mask national ID and other sensitive fields by default. Avoid placing sensitive values in URLs, logs, notifications, or audit payloads.
- Do not expose cross-fund data in a combined detail view unless the actor has explicit access to each relevant fund. If access is partial, show only permitted sections and explain that some sections are unavailable without disclosing their contents.

## Integrity and consistency
- Use stable IDs and server-side pagination.
- Avoid join fan-out: aggregate each domain separately or use distinct IDs before joining.
- Financial totals must reconcile to the authoritative ledger and distinguish posted, pending, reversed, and voided states.
- Timeline events are append-only. Corrections create compensating events; they do not overwrite history.
- All timestamps are server-generated and rendered in the configured Thailand timezone.
- Record source watermark/cutoff for reproducible historical views.

## Sandbox boundary
Current `rebuild/app/index.html` uses browser-side synthetic fixtures only. The Member 360° view does not read Supabase, store real documents, perform real authorization, or create immutable audit records. No Production credentials or real personal data may be added to this branch.

## Acceptance gate
Before any real-data activation: verify original source fields; implement server-side RBAC and row-level scope enforcement; test private document access; reconcile ledger projections; verify audit append-only behavior; run privacy and cross-fund isolation tests; obtain explicit approval for a separate non-production backend before any integration.
