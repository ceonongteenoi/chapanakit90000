# Security & Access Monitoring Contract

## Purpose
Provide an auditable, privacy-preserving view of authentication and authorization events. The current interface is a synthetic Sandbox only; it is not connected to an identity provider, production audit store, or live security telemetry.

## Trusted security boundary
- Authentication, authorization, fund/tambon scope resolution, account state and session validity are enforced by trusted server-side services. Client filters and role labels are never authority.
- Members remain self-only. Staff access is restricted to explicitly assigned fund and tambon scopes. Admin may perform all configured system capabilities, but privileged actions remain attributable, reasoned and audited.
- A suspended account is denied by the backend. Session revocation and account suspension require an authorized server workflow and read-back verification.

## Event contract
Each event should include a stable event ID, server timestamp, actor ID, event type, target reference, fund/tambon scope where applicable, outcome, reason/reference, correlation ID, source and policy/rule version. Events are append-only; corrections are represented by linked events, not edits to historical entries.

Never log passwords, authentication tokens, session secrets, full national ID numbers, or unnecessary personal data. Mask identifiers in UI and exports. Apply an approved retention schedule and access controls to security logs.

## Detection and response
- Detection thresholds and rule versions are documented and reviewable.
- Alerts are review signals, not proof of wrongdoing. False positives require a human disposition with actor, reason and timestamp.
- Do not automatically change roles, suspend accounts, revoke sessions, or modify fund/tambon scopes based solely on a synthetic fixture or risk score.
- Real enforcement occurs server-side, with least privilege, rate limiting, appropriate MFA policy, session controls and auditable response workflow.
- Exports require explicit permission and are themselves audited.

## Privacy and operational controls
Limit event detail to what an authorized reviewer needs. Avoid exposing sensitive account data in notifications. Define who can read security events, response ownership, escalation policy, retention, and incident review before enabling live collection.

## Acceptance gate
Before production use, test trusted identity, server-side scope checks, append-only storage, event integrity, secret redaction, duplicate delivery/idempotency, false-positive handling, session revocation, export authorization, and audit linkage in an isolated non-production environment. No Production connection or automated response is authorized by this document.
