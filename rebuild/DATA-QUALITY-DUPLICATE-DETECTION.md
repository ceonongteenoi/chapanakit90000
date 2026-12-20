# Data Quality & Duplicate Detection Contract

## Purpose and safety
Provide a review queue for possible data-quality issues. Detection is advisory only. No automatic merge, deletion, overwrite, status change, or application rejection is permitted. Current UI fixtures are synthetic and browser-only.

## Issue classes
- Possible duplicate person: candidate signals may include normalized name/contact or verified identity-match result, but weak signals are never sufficient to merge.
- Missing or invalid field: compare only against a source-verified field inventory and field-level rules. Do not flag fields that have not yet been confirmed in original forms.
- Orphan relationship: application, membership, payment, document, or audit reference cannot resolve to its authoritative parent record.
- Scope inconsistency: related records disagree on fund/tambon scope; never repair by guessing.
- Financial inconsistency: ledger/reconciliation mismatch is routed to finance review, not member-record auto-correction.

## Candidate detection
- Use deterministic internal IDs for record references.
- Normalize only for candidate generation; retain original source values unchanged.
- Use configurable thresholds and record the rule/version that generated each candidate.
- Never use name-only matching as proof of identity.
- Do not expose full national ID or other sensitive values in candidate lists. Show masked values and only to authorized reviewers.
- Candidate pairs must be fund-aware. Cross-fund similarity is a warning and does not merge membership or application records.
- Same-fund duplicate application policy remains a block at submission; cross-fund duplicates remain warning-only.

## Review workflow
1. Create a finding with finding_id, rule_id/version, target IDs, fund/tambon scope, severity, evidence references, and detected_at.
2. Assign to a permitted reviewer; reviewer cannot silently modify source records.
3. Reviewer records disposition: confirmed issue, false positive, needs evidence, or referred for correction.
4. Any source correction uses the owning domain workflow, requires actor, reason, timestamp, before/after references, and append-only Audit Event.
5. Re-run detection after a committed correction and retain the original finding history.

## Authorization
- Enforce access on the server for each finding and each linked record.
- Admin may review all scopes; staff see only assigned fund/tambon scopes; members cannot enumerate quality findings.
- Client filters are presentation only, never authorization.
- Exports require explicit permission and are audited.

## Acceptance and operational controls
- Findings are idempotent by rule version and target record set.
- Preserve source values and provenance.
- Distinguish unresolved, confirmed, false-positive, and corrected states.
- Provide evidence trail and reviewer reason.
- Never auto-merge or delete people.
- Financial findings route to reconciliation controls.
- Sandbox must display synthetic-data warnings and must not connect to Production.

## Activation gate
Before live detection: approve source-field inventory, implement backend rules and access checks, test false-positive rates using authorized non-production data, define reviewer responsibilities, implement append-only audit events, and obtain explicit approval for separate non-production integration.
