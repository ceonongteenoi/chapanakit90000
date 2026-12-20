# V102.09 — Live schema and Storage authorization boundary audit

Status: read-only audit of the connected Supabase project and repository source on 2026-12-20. This document records architecture evidence only. It is not an authorization implementation and does not approve a Production change.

## Executive finding

**NO-GO for server-side payment-proof rollout on the current normalized data model.** The current application proof path stores evidence on the legacy client-side payment object as `p.proof`; the normalized `v67_payments` table has no proof field or payment-proof relation, and `v67_documents` has no payment parent. The connected database also returned zero rows in `v67_payments`, `v67_documents`, and `v70_sync_operations` at audit time. These counts are aggregate-only and do not establish where all live business records reside.

Do not infer that there are no real payments or proofs. The application source includes a read-only Admin fallback to the legacy KV snapshot when normalized member/application tables are empty. No legacy KV rows, member records, payment details, proof contents, object names, or file paths were read for this audit.

## Evidence captured

### Repository source

- Current `index.html` stores proof data as `p.proof` on legacy `S.pays` objects.
- Initial payment creation attaches the selected proof object to each newly created legacy payment record.
- Late attachment writes to `p.proof` after checking the existing record, the `fin.receive` permission, and that a proof is not already present.
- Viewing and receipt rendering read `p.proof` in the browser. V102.08 added a dedicated `payment_proof.read` frontend gate, but it does not protect data already delivered to the browser or provide server-side authorization.
- The normalized payment and document adapters do not provide a payment-proof read/write route.

### Connected database metadata

Aggregate row counts returned by read-only SQL on 2026-12-20:

| Relation | Rows |
|---|---:|
| `public.v67_payments` | 0 |
| `public.v67_documents` | 0 |
| `public.v70_sync_operations` | 0 |

The `v67_payments` schema has payment/member/fund identifiers and financial lifecycle fields, but no proof field or proof relation. The `v67_documents` schema has `member_id`, `application_id`, and `claim_id` as mutually exclusive parent fields; no `payment_id` exists. The table's check constraint requires exactly one of those three parent fields.

### Storage metadata and policies

- The only inspected bucket metadata row was private bucket `docs`.
- Its configured `file_size_limit` and `allowed_mime_types` were both NULL (no bucket-level cap or MIME allowlist configured).
- Existing `storage.objects` policies for `docs` authorize by bucket ID and broad application role. The read policy does not resolve a `v67_documents` parent or a payment/member/fund/tambon relationship. Insert/update/delete policies likewise do not bind an object path to a verified parent row.
- The `v67_documents` table's own RLS has separate member/application/claim scope checks, but those checks do not automatically constrain the bucket-level `storage.objects` policies.

This is a policy-design gap, not evidence that an unauthorized read or write has occurred. No Storage object metadata, names, contents, or signed URLs were queried.

## Why a new Edge Function alone is insufficient

A server-side function cannot safely authorize a legacy `p.proof` value that is only embedded in a browser-side legacy KV snapshot without first establishing a trusted server-side payment identity and evidence mapping. Using a client-supplied receipt number, member ID, fund ID, or object path as authority would create an IDOR/BOLA risk.

Likewise, using the existing `v67_documents` relation by assigning a payment proof to `member_id` would conflate payment evidence with general member documents and could permit access unrelated to the exact payment transaction.

## Required implementation sequence

1. **Inventory legacy evidence without exposing content.** In an approved read-only process, map legacy payment IDs/receipt identities to proof-presence flags, data types, byte sizes, and stable hashes only. Keep all member/financial details out of audit output. Confirm how legacy KV blob references resolve and whether one proof is shared across multiple payment rows.
2. **Choose a normalized parent model.** Compare adding a `payment_id` parent to a document relation versus a dedicated `payment_proofs` relation. Define foreign keys, one-parent constraints, indexes, retention, versioning, void/refund behavior, and audit semantics. No schema choice is approved by this document.
3. **Specify trusted server authorization.** Resolve the payment row server-side, derive member/fund/tambon from trusted relations, verify active profile and explicit `payment_proof.read` capability, then enforce the exact scope. Do not trust scope fields supplied by the client.
4. **Bind Storage access to metadata.** A download endpoint must authorize the exact payment-proof row before creating a short-lived signed URL. Upload must validate size and MIME server-side, use a non-guessable object key, and finalize metadata/audit atomically or provide a reconciliation path.
5. **Test in an approved disposable environment.** Include cross-member/cross-fund denial, Admin cross-scope audit, Treasurer/Collector role cases, member self-access if enabled, void/refund retention, missing/orphan object reconciliation, expired links, idempotency, and concurrent attach attempts.
6. **Migrate only after compatibility proof.** Keep legacy reads available during a controlled window. Verify record counts and hashes without exposing proof contents. Do not delete legacy blobs or change existing policies until migration parity and rollback are demonstrated.

## Explicit non-actions

This audit did not:
- read legacy KV business rows or proof values;
- query Storage object names, paths, metadata, or contents;
- create or modify tables, columns, functions, triggers, policies, bucket configuration, or secrets;
- deploy or update any Supabase Edge Function;
- change Auth, member, payment, or Production data;
- create a Vercel Preview or deploy the website.

## Readiness decision

V102.08 frontend gating is merged and its CI passed, but payment-proof server authorization is **not ready for Production**. The next implementation unit must be a reviewed schema/authorization design plus synthetic disposable-environment tests. Production migration and Edge Function deployment require separate validation after that unit passes.
