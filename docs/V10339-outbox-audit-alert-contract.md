# V103.39 — Outbox Audit Integrity and Alert Contract

## Purpose
Define synthetic tests for operational alert thresholds, deduplication, audit-chain integrity, and telemetry redaction. This is a contract model, not a production audit implementation.

## Alerting
- Alert on oldest pending age, dead-letter rate, retry pressure, and unknown queue states.
- Thresholds must be configurable and calibrated from real non-production workload measurements.
- Deduplicate repeated alerts within a defined window while allowing a new alert in a later window.
- Alert delivery failures need their own observable retry/dead-letter path; an alert must never be treated as delivered merely because it was queued.

## Audit integrity
- Each event carries a stable operation correlation ID, action, canonical revision, timestamp, sequence, and previous-record hash.
- Detect modification, removal, and reordering in the synthetic chain.
- Hash chaining is tamper-evident only when hashes are anchored outside the mutable store. It is not a substitute for immutable storage, signed checkpoints, restricted write access, or backups.
- Audit records are not an authorization source. Authorization must always use current canonical server-side state.

## Data minimization
- Redact national ID patterns, bearer credentials, access/refresh tokens, and passwords from telemetry.
- Production implementation must avoid collecting sensitive values in the first place; regex redaction is only a secondary guard.
- Restrict audit and alert access by least privilege and define retention/deletion requirements.

## Production gates
Before implementation, specify an external checkpoint strategy, key management if signatures are introduced, alert routing and acknowledgement, retention, access controls, and recovery procedures. Test against a separate non-Production Supabase project before any rollout.

## Exclusions
No Supabase, Auth API, Edge Function, SQL, real member data, credentials, Vercel Preview, Merge, or Deploy is used. The in-memory hash chain is illustrative and not cryptographic proof of tamper resistance.
