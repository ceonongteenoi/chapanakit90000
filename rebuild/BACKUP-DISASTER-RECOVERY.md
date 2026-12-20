# Backup & Disaster Recovery Contract

## Purpose and boundary
Define a recoverable, auditable backup and disaster-recovery capability for the funeral-assistance system and its supporting document store. This is a design contract only. The current UI uses synthetic fixtures; no live backup, restore, schedule, credentials, or Production resources are accessed.

## Recovery objectives
- Define Recovery Point Objective (RPO) and Recovery Time Objective (RTO) per service and data class, approved by the organization before implementation.
- Identify dependencies: database, object/document storage, authentication/configuration, scheduled jobs, and integrations.
- Document the maximum tolerable data loss and downtime for member registration, application processing, and finance operations.
- Review objectives periodically and after material system changes. Do not invent target values before owners approve them.

## Backup policy
1. Use provider-supported database backups/PITR where available, plus independent exports where justified.
2. Back up private document/object storage and metadata consistently; a database-only backup is not sufficient if records reference stored files.
3. Encrypt backups in transit and at rest. Keep encryption keys and recovery credentials separate from backup data.
4. Apply least-privilege, separate backup identities; prohibit routine application credentials from deleting backup generations.
5. Define retention, rotation, legal hold and secure disposal with data owners. Retention must meet applicable privacy and recordkeeping obligations.
6. Record backup ID, source, scope, start/end time, completion state, source watermark, size, checksum/manifest, encryption-key reference, retention expiry and error details. Never store secrets in logs.
7. Use immutable or deletion-protected copies where supported and protect against compromised primary credentials.
8. Monitor scheduled jobs and alert on missed, partial, stale or failed backups. A job marked complete is not proof that a restore will work.

## Restore and disaster recovery
- Restore only into an isolated, access-controlled recovery environment by default.
- Verify checksum/manifest, schema compatibility, file availability, database-to-file references, row counts and critical business invariants before declaring a restore successful.
- Test point-in-time recovery and document the selected recovery point, data gap, and reconciliation required.
- A Production restore requires a separate approved change plan, incident commander/authorized approver, reason, scope, downtime notice, rollback plan and explicit go/no-go checkpoint.
- Never overwrite Production directly from a Sandbox or test restore.
- Preserve the pre-restore state where technically possible and define a safe rollback/forward-recovery strategy.
- After restore, rotate potentially exposed credentials, verify access controls, check audit continuity and reconcile financial records before reopening operations.

## Separation of funds and data
- Preserve funeral-assistance and welfare-fund boundaries, plus tambon scope and record relationships.
- Welfare fund remains collection-only; recovery must not create membership or application records.
- Ensure backup/restore includes linked data consistently without widening access to private member documents.

## Audit and access
- Backup operators may run approved backup jobs but cannot approve Production restore alone.
- Restore approver must be distinct from the operator for Production recovery.
- Log actor, timestamp, source, target environment, backup ID, reason, approval reference, checks performed, result and any exception.
- Audit history is append-only. Never log passwords, tokens, encryption keys or full sensitive identifiers.
- Access to backup contents is restricted and reviewed; exports and restore drills are auditable.

## Restore drill and acceptance
- Run scheduled restore drills in an isolated environment with synthetic or approved masked data.
- Measure actual restore duration against approved RTO and recovered data point against approved RPO.
- Verify member/application links, fund/tambon scope, financial totals and document references.
- Record pass/fail, evidence, defects, corrective actions and retest outcome.
- A failed or untested restore must be reported as Unknown/Not verified, never Healthy.

## Acceptance gate
Before live enablement: approve RPO/RTO and retention; verify provider capabilities and costs; implement encryption and separated credentials; test database and file consistency; implement restore approval and immutable audit; prove isolation and recovery drills; and obtain explicit approval for a non-production integration. This contract does not authorize Production changes, scheduled jobs, backup creation, restore, deployment or credential changes.
