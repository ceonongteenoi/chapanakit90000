# Parallel Rebuild V1 — Screen and Workflow Map

**Status:** design specification; synthetic-data UI work only.
**Parent blueprint:** `rebuild/README.md`

## Global application shell

- Sign-in / session recovery
- Organization and active tambon/fund context
- Role-aware navigation
- Global search (server-authorized results only)
- Notifications and task inbox
- User profile and sign-out
- Persistent system status: data source, environment, and incomplete/denied capabilities

Never show a count as zero when its source is unavailable. Display a distinct unavailable, restricted, or failed state.

## Navigation map

### 1. Overview
- Operational dashboard
- Pending applications and tasks
- Member and fund summaries
- Alerts and data-quality warnings
- Admin Intelligence (Admin capability only)

### 2. Members
- Member register with filters by tambon, fund, status
- Member profile and membership history
- Fund memberships and eligibility summary
- Beneficiaries
- Documents and verification history
- Duplicate identity review (restricted workflow)

### 3. Applications
- Application register
- New application using the established original form headings and field semantics
- Application detail and submitted documents
- Duplicate check: same-fund block; cross-fund warning
- Review, return for correction, approve/reject, withdraw
- Full status and decision timeline

### 4. Funds
- Fund directory and configuration
- Fund purpose, membership criteria, application period, fees
- Tambon scope and staff assignments
- Explicit collection-only mode for the welfare fund
- Configuration history

### 5. Finance
- Payment and collection register
- Member/fund ledger
- Arrears and levy rounds
- Expenses
- Financial claims and beneficiaries
- Reconciliation and correction workflow
- Financial reports and audit evidence

### 6. Receipts and documents
- Receipt issue workflow
- Separate receipt sequences by issuing group/fund
- Print preview based on approved real paper formats
- Void/reissue with reason and audit event
- Document access and download history

### 7. Reports
- Member reports
- Application pipeline and outcomes
- Fund and collection reports
- Expenses and claims
- Tambon comparison with clear scope
- Audit and data-quality reports
- Export only from authorized, complete datasets

### 8. Administration
- Staff accounts and role assignments
- Capability matrix
- Tambon and fund scope assignments
- Fund/application settings
- Form configuration
- Audit log
- Backup and recovery controls
- Notification configuration
- Admin Intelligence Center

## Key workflows

### Member enrollment
1. Select fund and tambon context.
2. Capture identity and required member information.
3. Validate format and required fields.
4. Check same-fund duplicate candidates; show cross-fund warnings separately.
5. Review all information and consent.
6. Submit through an idempotent server-side command.
7. Record audit event and display a durable reference number.

### Application review
1. Open a scoped application queue.
2. Review minimum-necessary applicant data and documents.
3. Inspect duplicate warnings and eligibility results.
4. Return for correction or submit a decision through a protected decision command.
5. Record actor, timestamp, reason, previous state, and next state.
6. Notify applicant/staff through an outbox after the transaction commits.

### Payment and receipt
1. Select member, fund, and payment obligation.
2. Validate fund purpose, membership, amount, and period.
3. Submit a unique idempotent payment command.
4. Commit payment, allocation, audit event, and receipt sequence atomically.
5. Generate receipt only after successful commit.
6. Corrections use reversal/void records; never silently overwrite issued financial history.

### Claim and expense
1. Register claim and beneficiary evidence.
2. Verify fund and member scope.
3. Review eligibility and required documents.
4. Approve or reject using explicit capability.
5. Record expense/payment with audit and idempotency.
6. Expose totals only when all required datasets are loaded and authorized.

## Common UI states

Every list, detail panel, and report must support:
- Initial / not requested
- Loading
- Loaded with records
- Loaded and genuinely empty
- Restricted / denied
- Failed with retry guidance
- Partial capability unavailable (clearly labelled; never masquerade as complete)

## Responsive behavior

- Mobile: bottom navigation for primary destinations, compact filters, single-column forms, sticky primary action only where safe.
- Desktop: persistent sidebar, dense tables with accessible row actions, detail drawers where they do not hide critical context.
- Tablet: collapsible navigation and adaptive table/card presentation.
- Preserve readable Thai typography, adequate contrast, keyboard focus, screen-reader labels, and reduced-motion preferences.

## Acceptance checklist for the first UI milestone

- [ ] Shell identifies environment clearly as non-production.
- [ ] No Production URL, project ref, key, token, or personal data is embedded.
- [ ] Navigation changes do not imply authorization; server policy remains authoritative.
- [ ] All primary pages render using synthetic fixtures only.
- [ ] Every page has loading, empty, denied, and failed states.
- [ ] Mobile and desktop layouts are usable.
- [ ] Form labels and application headings are traceable to the approved original form.
- [ ] Welfare collection-only mode is visibly distinct from application-enabled funds.
