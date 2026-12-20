# V102.15 — Legacy payment crosswalk and shared-proof association design

Status: design and source-contract proposal only. No migration, Edge Function, V70 sync runtime, Storage bucket/policy, Production data, Preview, or deployment is changed.

## 1. Verified source facts

- Legacy payment rows are created with a stable browser-side `id: uid('p')` and a separate receipt number `no: RC...`.
- The standard payment flow and monthly multi-fund flow may assign the same selected proof object to multiple newly created payment rows.
- V67 payments have UUID `id`, nullable unique `legacy_id`, and nullable unique `receipt_no`.
- Current V70 payment insert does not accept `legacy_id`; its select projection does not return it. It does return the normalized UUID.
- The V70 idempotency ledger is actor/operation-key scoped and expires after 30 days. It is not a durable crosswalk.

These facts establish design requirements, not a record-level mapping of Production data.

## 2. Recommended logical model

Do not use receipt number as the primary crosswalk key. Use a dedicated, immutable source identity.

### A. Payment identity crosswalk

Candidate relation: `public.v67_payment_legacy_links`

| Field | Purpose |
|---|---|
| `id uuid primary key` | Crosswalk row identity |
| `source_system text not null` | Stable namespace such as `legacy-kv` plus explicit version |
| `source_record_id text not null` | Exact legacy `S.pays[].id`, not receipt number |
| `payment_id uuid not null references v67_payments(id)` | Canonical normalized payment |
| `mapping_status text not null` | proposed, verified, quarantined, retired |
| `mapping_method text not null` | stable-key, operator-confirmed, controlled-import |
| `evidence_hash text` | Hash of canonical, privacy-minimized mapping evidence |
| `verified_by uuid`, `verified_at timestamptz` | Operator provenance for manual reconciliation |
| `reason text` | Required for manual correction/quarantine resolution |
| `created_at timestamptz not null` | Audit timestamp |

Constraints:
- Unique `(source_system, source_record_id)`: one source payment cannot silently map to two normalized payments.
- Unique `payment_id` for the one-to-one canonical mapping. If legitimate aliases are later proven, model aliases explicitly rather than weakening this invariant.
- Foreign key to payment with restrictive deletion semantics; financial history is not cascade-deleted.
- Only verified mappings may be used by proof migration/read resolution. Proposed or quarantined mappings fail closed.
- No update/delete for ordinary browser roles. Corrections are append-only status transitions with reason and audit.

### B. Proof asset and payment association

The legacy flow can attach one proof object to several payment rows. A one-row-per-payment proof table with a unique Storage path would force duplicate object copies or lose the original shared relationship.

Prefer two logical layers:

1. **Proof asset** — one verified stored object, content hash, MIME, byte size, source namespace/key, upload/import state, and retention metadata.
2. **Payment-proof association/version** — links the asset to one canonical payment, with per-payment version, active/superseded/quarantined state, actor, reason, and audit provenance.

This preserves one original asset while recording each payment relationship independently. Every read must authorize the requested payment association, not merely possession of the asset ID.

Candidate constraints:
- Unique source asset identity per source namespace/key when known.
- Unique `(payment_id, version_no)` for each association.
- At most one active association/version per payment.
- An asset may have multiple payment associations only when the source flow or operator-confirmed reconciliation establishes sharing.
- No active association for a pending, missing, hash-mismatched, or quarantined asset.
- Retention is governed by all associated payment records and financial retention policy; no cascade delete from one payment.

This model represents observed shared-source behavior without assuming multiple simultaneous proof files are allowed. V102.10's business decision about proof cardinality remains open.

## 3. Deterministic migration rules

For each legacy payment:
1. Use exact legacy payment `id` as `source_record_id`; preserve source namespace and schema/version.
2. Resolve to a normalized payment UUID only through an existing trusted `legacy_id` or an explicit operator-confirmed crosswalk row.
3. Independently validate member UUID, fund UUID (including central fund), payment type/period, amount, date, status, and receipt number as corroborating fields.
4. If no stable mapping exists, if more than one normalized candidate exists, or if corroborating fields conflict, quarantine the case. Do not guess by receipt number, member, amount, or date.
5. For a shared legacy proof, inventory one asset and create one payment association per verified payment row. Do not clone or attach it to a guessed payment.
6. Preserve the legacy source until every association is verified and readable under intended actor roles. Keep a rollback pointer to the original source key.
7. Reconcile object presence, MIME, byte size, and SHA-256 using synthetic/disposable fixtures first. Do not put proof contents, ID numbers, or personal data into logs.

## 4. New-write identity requirement

A stable source identity must be created or retained by trusted code at the same logical point as the payment insert. The current V70 allowlist must not be bypassed by adding an unreviewed client field.

Before runtime changes, choose one of:
- a dedicated server command that atomically creates payment + source crosswalk;
- a server-controlled source key accepted only after namespace, actor, uniqueness, and payload validation;
- a migration/import-only crosswalk command not used by ordinary browser writes.

The design must handle idempotent retries, same source key with changed payload (conflict), concurrent attempts, transaction rollback, and actor/scope enforcement. The 30-day V70 idempotency ledger must not be treated as permanent identity storage.

## 5. Required tests

Disposable PostgreSQL tests should cover:
- one source key → one normalized payment;
- duplicate same key/same payment idempotent replay;
- same source key/different payment rejected;
- same payment/different source key rejected under one-to-one mapping;
- concurrent insert race with unique constraint;
- proposed/quarantined mappings cannot resolve proof;
- mismatched member/fund/amount/status is quarantined;
- one shared asset linked to two verified payments remains one asset with two independently authorized associations;
- revoking access to one payment does not expose the other association;
- deleting/voiding one payment does not cascade-delete shared evidence;
- all manual decisions require actor, reason, and immutable audit.

Supabase integration tests must additionally verify JWT/GoTrue identity, RLS, Storage object isolation, signed URL issuance, and expiry. PostgreSQL-only tests cannot prove those behaviors.

## 6. Open decisions and release gate

V102.10's five business decisions remain open. This proposal does not authorize member self-service, Collector upload/replace, new file size caps, or retention/deletion policy.

NO-GO for Production migration. No legacy proof contents or Production rows were read. No schema, runtime, Storage, secret, Preview, or deployment changes were made.


## 7. What the disposable SQL prototype does not prove

The V102.15 SQL fixture is deliberately a constraint prototype, not a production authorization implementation. Its temporary view only demonstrates that a quarantined mapping or non-verified asset is excluded from the fixture's eligible set. It does **not** prove per-user RLS, four-tambon/fund scoping, signed URL isolation, Storage policy enforcement, actor-bound audit, or concurrent behavior under Supabase JWT identities. Those require separate disposable Supabase integration tests before any rollout decision. The SQL fixture uses synthetic UUIDs and rolls back its transaction; it must not be interpreted as an approved schema migration.
