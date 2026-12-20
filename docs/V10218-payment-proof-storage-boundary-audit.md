# V102.18 — Payment Proof Storage Authorization Boundary Audit

## Status

Repository-only source audit and design gate. No Storage policy, bucket configuration, application behavior, Production data, object, Auth setting, secret, or Edge Function was changed. No object path or file content was inspected.

## Sources reviewed

- supabase/migrations/20261128042701_shared_auth_role_based_kv.sql
- docs/V10166-storage-object-metadata-scope-audit.md
- docs/V10183-storage-authorization-boundary-contract.md
- docs/V10181-legacy-storage-readonly-compatibility.md
- V102.10–V102.17 payment-proof design and authorization records.

## Verified source behavior

### Current private bucket policy

The reviewed migration creates or updates the docs bucket as private and defines four Storage object policies:

- SELECT: Admin, Treasurer, Registrar, Auditor.
- INSERT: Admin, Treasurer, Registrar.
- UPDATE: Admin, Treasurer, Registrar.
- DELETE: Admin only.

The policy predicates check bucket_id = 'docs' and public.app_role(). The public.app_role() helper reads app_role from JWT app_metadata. The policies do not join the object name/path to v67_documents, v67_payments, or a parent member/application/claim record. They do not test tambon or fund ownership.

### Consequences for payment proofs

1. Storage SELECT currently grants bucket-wide object read to its allowed roles. It does not enforce payment-row RLS, member ownership, fund, or tambon scope.
2. Treasurer, Registrar, and Admin can insert/update objects in the bucket based on the JWT role branch, without a policy-level proof reservation or canonical payment relationship check.
3. Auditor has bucket-wide Storage read under the current migration, while Executive is not included in the Storage SELECT role list even though Executive has a broad payment-row SELECT branch in the reviewed V67 policy. Payment-row visibility and Storage object access are independent and can diverge.
4. Collector is not in the current Storage read/insert/update role lists. Legacy KV permissions and frontend capabilities do not grant Storage object access.
5. A private bucket is not the same as a parent-scoped bucket. Private status prevents public access but does not narrow access among authenticated roles allowed by these policies.
6. A client-side payment_proof.read check is not a server-side Storage authorization control.

Storage authorization and payment-row RLS are independent boundaries. These are source-policy findings, not evidence that a particular object was accessed improperly.

## Legacy compatibility constraints

- The legacy KV blob namespace is b/<hash>; its content-addressed object name does not prove a member, fund, tambon, or payment relationship.
- The existing legacy read path has used short-lived signed downloads. Preserve that compatibility while the legacy KV read-only fallback remains in use.
- Do not add a direct storage.objects to v67_documents join policy for all objects: legacy KV blobs do not carry normalized document parent IDs.
- Existing audit records report one aggregate object in the Production docs bucket and zero v67_documents rows at the time of that prior read-only audit. The object's path and purpose were intentionally not read; do not infer that it is orphaned or safe to delete.
- Existing source tests that mock upload/download behavior do not prove actual Storage RLS, JWT role behavior, or signed URL expiry in a real Supabase Storage service.

## Required payment-proof server boundary

1. Authenticate the caller and resolve the active application profile on the server.
2. Accept a canonical payment UUID and an operation, not a client-supplied object path, bucket, receipt number, legacy ID, or arbitrary metadata row ID.
3. Resolve payment, member, fund, and tambon relationships from trusted database records.
4. Apply a proof-specific authorization decision; do not inherit broad document or bucket role policies.
5. Reserve a unique opaque object key server-side and bind it to the payment-proof relation before upload.
6. Validate actual bytes, MIME signature, size, hash, and lifecycle state on the trusted server boundary.
7. Keep the bucket private. Issue a short-lived signed URL only after rechecking proof association and actor scope.
8. Make replacement/versioning, quarantine, restore, and deletion explicit audited lifecycle operations. Never permit arbitrary object overwrite or deletion by path.
9. Ensure a caller cannot substitute another payment UUID, proof UUID, bucket, or path between reservation, upload, finalize, and read.
10. Keep legacy b/<hash> reads separate until an explicit verified mapping exists.

## Required role decisions before implementation

- Admin: cross-tambon/cross-fund proof administration, with reason and audit for exceptional cross-scope actions.
- Executive/Auditor: decide proof-read scope independently of payment-row access. Do not silently inherit either payment RLS or current bucket-wide Auditor access.
- Treasurer: require an explicit proof capability and a verified fund/tambon scope rule; current bucket role access is too broad for a new payment-proof namespace.
- Registrar: no payment-proof access by default merely because the current bucket allows document uploads.
- Collector: no proof upload or read until separately approved and granted through a payment-aware endpoint.
- Member: own-payment proof self-service remains disabled pending explicit approval.
- Service role: server-only, never exposed to browser clients.

## Runtime tests required before any policy change

An approved disposable Supabase environment is required to test actual JWT/PostgREST/Storage behavior. No paid staging environment should be created without renewed approval.

- same-tambon permitted actor can access only a proof associated with an authorized payment;
- cross-tambon and cross-fund access is denied unless Admin authority applies;
- Executive/Auditor behavior matches the explicitly approved proof policy;
- Registrar and Collector cannot access payment proofs without explicit grants;
- member self-service remains denied until enabled by policy;
- arbitrary object path, bucket, payment ID, proof ID, and parent substitution are denied;
- unauthorized insert, upsert, update, signed URL creation, and delete are denied;
- signed URL is short-lived and cannot be minted for an out-of-scope proof;
- replacement preserves immutable prior versions and audit history;
- legacy b/<hash> read-only compatibility remains intact;
- failed upload/finalize cleanup cannot overwrite or delete unrelated objects.

## Release decision

**Production rollout remains NO-GO.** Current Storage policies are not sufficient as the authorization boundary for normalized payment proofs. Implement a separate payment-aware server endpoint and proof association, then verify real Storage behavior in an approved disposable environment. No Production change, Merge, Preview, or Deploy is requested.