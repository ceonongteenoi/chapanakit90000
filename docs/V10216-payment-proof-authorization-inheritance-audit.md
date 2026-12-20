# V102.16 — Payment-proof authorization inheritance source audit

Status: source audit and test specification only. Not a migration or authorization change.

## 1. Purpose

Define what the future payment-proof server must inherit from the existing canonical payment record, and identify permission assumptions that must be tested before proof upload, replacement, or signed-read endpoints are implemented.

## 2. Verified current source behavior

### V70 sync boundary

The current `supabase/functions/v70-sync/index.ts` payment allowlist:
- inserts receipt number, member ID, fund ID, payment type/period, amount, payment method/status, paid-at and notes;
- updates payment status, method, notes and void reason;
- selects the normalized payment ID, receipt/member/fund identifiers, payment attributes and lifecycle metadata;
- rejects payload fields outside the allowlist.

The payment entity has no proof object, Storage path, proof association ID, or legacy payment key in its insert/select contract. V70 sync is not a proof authorization endpoint.

### Existing V67 payment RLS

The V67 core migration defines:
- **Read:** Admin, Executive and Auditor roles have a broad role-based read branch; scoped `payments.read` users can read payments whose member belongs to their tambon (Admin is exempt from the tambon predicate); a member can read their own payment.
- **Insert:** requires `payments.create` and a member/tambon relationship; Admin is exempt from the tambon predicate.
- **Update:** role must be Admin or Treasurer and `payments.update` must be present.

These are the actual current payment-row policies. They are not proof-specific policies and do not by themselves authorize Storage object access.

### Existing document RLS

The current `v67_documents_read` policy permits Admin, Executive and Auditor, or a member reading their own document. The insert policy permits Admin, Registrar and Treasurer; delete is Admin-only. This document policy is not a safe substitute for payment-proof authorization because `v67_documents` has no payment parent and cannot bind a document to a canonical payment row.

## 3. Required inheritance contract for future proof endpoints

Every proof operation must resolve a canonical `payment_id` server-side and authorize against that payment and its member/fund/tambon relationship. Never authorize solely from a client-supplied Storage path, receipt number, legacy ID, filename, or browser capability.

| Actor class | Required default |
|---|---|
| Admin | Full cross-tambon and cross-fund authority, with reason and immutable audit for exceptional cross-scope changes |
| Treasurer | Only assigned fund/tambon scope, and only explicitly granted proof capability |
| Collector | Scoped read; upload/replace only if separately approved and granted |
| Registrar / Reviewer | Deny by default unless a specific capability is approved |
| Member | Own-payment access only if self-service is explicitly approved; currently not approved |
| service_role | Trusted server only; never expose to browser |

Important: the current V67 payment RLS has global read branches for Executive and Auditor. V102.16 does not silently reinterpret or remove those existing roles. Before implementing payment proofs, the owner must explicitly decide whether Executive/Auditor inherit global proof read or whether proof access is narrower than payment-row access. Do not assume Storage inherits Postgres RLS.

## 4. Required fail-closed tests

Disposable PostgreSQL tests:
1. payment row cannot be resolved outside the actor's allowed scope;
2. cross-tambon Admin operation succeeds only under Admin identity and writes actor/reason audit;
3. Treasurer without assigned fund/tambon scope is denied;
4. Collector read is scoped; upload/replace denied absent explicit capability;
5. Registrar and Reviewer denied by default;
6. Member cannot read another member's proof;
7. quarantined crosswalk, non-verified asset, superseded association and voided/retired proof cannot issue a read authorization;
8. client-supplied object path or receipt number cannot select another payment.

Disposable Supabase integration tests:
- verify real JWT/GoTrue claims, PostgREST RLS, Storage policy behavior, signed URL expiry and object isolation;
- verify signed URL cannot be minted for a payment the actor cannot read;
- verify service-role credentials never reach browser responses or logs.

## 5. Open decisions

1. Should Executive and Auditor retain global proof-read access, matching the current broad payment-row read branch?
2. Should Collector receive proof upload/replace, in addition to scoped read?
3. Should members receive self-service proof access to their own payments?
4. Confirm one active proof per payment with retained superseded versions.
5. Confirm accepted formats, maximum source/stored size, and retention after void/refund.

## 6. Release boundary

No schema, RLS, Storage policy/configuration, Edge Function, Auth, secrets, Production rows, legacy KV records, proof bytes, Preview or deployment changes were made. V102.16 is a source audit and test contract only. Production remains NO-GO until the open decisions are approved and disposable Supabase integration tests pass.
