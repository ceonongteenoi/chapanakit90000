# V99 Identity Cryptography Forensic Findings

**Review date:** 2026-12-11  
**Scope:** Read-only inspection of Production catalog metadata, active Edge Function source, and Preview browser adapter. No identity values or member rows were queried.

## Findings

| Surface | Verified behavior | Meaning |
|---|---|---|
| `v67_members.id_card_hash` | Nullable; no default | Schema column alone does not prove hashes are populated |
| `v67_members.id_card_ciphertext` | Nullable; no default | No evidence of automatic encryption in inspected triggers |
| Member triggers | Audit row + updated timestamp | No ID encryption/hash trigger found |
| Public DB functions | No inspected source references ID hash/ciphertext or identity encryption/digest | No database-side derivation contract found |
| Active `v70-sync` member allowlist | `id_card_last4` only | Does not write full ID, ciphertext, or identity hash |
| Active `v70-sync` `sha256(stable(...))` | Hashes sync operation envelope | Idempotency/ledger payload hash, not an identity fingerprint |
| `v67_audit_row` SHA-256 | Hashes audit-chain event metadata | Audit integrity digest, not an identity fingerprint |
| Preview member mapping | `idc:''`, `idcLast4` from last four column | Browser cannot exact-match cloud members by full ID |

## Security decision

Do not implement duplicate detection by:
- Comparing the raw applicant ID with an assumed existing hash format.
- Matching only the last four digits.
- Assuming a plain SHA-256 digest of a 13-digit ID is safe.
- Treating the audit-chain digest or sync operation hash as an identity hash.

## Required architecture

1. Identify the authoritative identity encryption and fingerprinting owner. At present, no such contract was verified.
2. Select a keyed fingerprint (for example, HMAC-SHA-256) with a server-managed secret, explicit key version, rotation and backfill plan.
3. Store application identity fingerprints in a server-only indexed structure linked to application records; never place raw IDs or fingerprints in general browser state.
4. Resolve memberships using `v67_member_funds` and classify same-fund conflicts as blocks and other-fund matches as warnings.
5. Recheck the duplicate condition transactionally at final submission to close race conditions.
6. Test with synthetic records in an isolated database before any Production migration or deployment.

## Safety boundary

No schema, trigger, RLS policy, Edge Function, Production record, or secret was changed or read. No identity values were retrieved. This document records metadata and code behavior only.
