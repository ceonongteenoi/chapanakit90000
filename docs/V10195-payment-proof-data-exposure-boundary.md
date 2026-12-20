# V101.95 — Payment proof data exposure and migration boundary

Status: source-level audit and static regression tests only. This is not a live access test and does not establish that any person has accessed a proof improperly.

## Evidence from current main source

Reviewed `index.html` at commit `21f771c917838a4e4aafc7e3cedcc86b8413d8d2`.

1. The V67 adapter's explicit `v67_payments` projection includes payment identity, member/fund IDs, type, amount, date, method, collector, notes and status. It does not include a proof path, proof metadata relation, or proof content field.
2. The V67 adapter maps payment rows into client state without assigning a `proof` property. Its normalized payment mapping therefore does not restore legacy proof attachments.
3. Legacy proof attachment is stored as `p.proof` on the client-side payment object. Initial attachment and late attachment use the legacy KV-backed application state path, not a normalized payment-proof table.
4. `loadLegacyKvReadOnly(profile)` explicitly requires an authenticated Admin profile and reads legacy KV records. `loadProductionReadState(profile)` falls back to that legacy snapshot only for Admin when normalized member/application tables are empty.
5. The legacy KV synchronization path `sbSync` also checks for an authenticated Admin profile before operating. The reviewed source labels the V67 adapter read-only and states that business writes are not enabled there.
6. The proof-view handler renders the `p.proof` object already present in client state. It does not independently fetch a payment-bound object or verify a normalized proof metadata row.

## What can and cannot be concluded

- The current normalized payment read projection does not carry legacy proof attachments.
- Legacy proof viewing depends on the legacy KV snapshot path; the reviewed fallback is Admin-only.
- This is a migration and consistency boundary: a normalized payment record and a legacy proof object do not yet have a durable normalized relationship in the reviewed frontend path.
- Static source review cannot establish the effective Production RLS result, all runtime call paths, or whether any proof is exposed to an unauthorized user.
- Do not infer that a normalized payment row with no proof field means its legacy proof object has been deleted. It may remain in the legacy KV/blob path.
- Do not remove legacy proof data, disable legacy reads, or migrate blobs until a record-level reconciliation can map each proof to a stable payment UUID and fund/member scope.

## Recommended migration contract

1. Treat `payment_id` as the authoritative parent; do not attach proof to a member/application/claim document as a workaround.
2. Preserve the original legacy proof until a normalized proof record and object are verified readable under the intended scope.
3. Build a reconciliation report using synthetic/disposable data first: payment identity, fund identity, legacy proof presence, normalized proof metadata, object presence, and checksum/size. Avoid exporting proof contents or personal data into audit logs.
4. For real migration, use a reviewed server-side process with idempotency, versioning, immutable audit events, and rollback/reconciliation.
5. Apply the same exact-payment fund authorization to metadata reads, object download, receipt display/export, replacement, and archive.
6. Do not change existing bucket policies or delete old KV/blob objects as part of this audit.

## Static regression coverage

Tests pin the explicit V67 payment projection, normalized payment mapping, Admin-only legacy KV fallback, Admin-only legacy KV sync, and the current proof view's dependence on in-memory legacy `p.proof`.

## Safety boundary

No SQL migration, RLS or Storage policy, bucket setting, Edge Function, Auth setting, secret, application code, Storage object, Production data, Vercel Preview, or deployment is changed by this audit.