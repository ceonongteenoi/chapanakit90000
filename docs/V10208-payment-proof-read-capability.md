# V102.08 — Payment-proof read capability boundary

Status: frontend defense-in-depth change and source-contract tests. This is not a server-side authorization boundary and does not establish that legacy proof bytes are inaccessible through other client data paths.

## Changes
- Added a dedicated `payment_proof.read` capability to the Admin role-permission matrix.
- Admin remains allowed through the existing wildcard permission.
- No non-Admin built-in role receives this capability by default. The Admin may grant it explicitly through the existing role-permission screen after the organization's role policy is approved.
- `A.proofView` checks the capability before rendering proof content.
- Printed receipts append image proof only when the capability is present.
- The receipt-row observer shows a locked indicator instead of a proof-view action when a proof exists but the capability is absent.
- The new capability is deliberately not aliased to `fin.view`, `fin.receive`, or `documents.read`.

## Evidence and limits
- The legacy proof object is stored on the client-side payment object as `p.proof`.
- The generic click dispatcher routes `data-act` to `A[action]` and does not itself enforce permissions.
- The existing V67 mapping maps `payments.read` to `fin.view`; this is a broader payment-record permission and is not reused for proof reading.
- Existing normalized `v67_payments` projections do not include a proof field. This change does not migrate proof files or create a payment-bound Storage metadata model.
- The capability is enforced in frontend handlers and print composition only. It cannot protect bytes already delivered to an untrusted browser, data in local backups, developer tools, or any backend endpoint that returns proof payloads. Server-side authorization and payment-bound storage are still required before treating this as a complete security fix.

## Safety
- No production data, Storage object, Supabase policy, schema, Auth setting, Edge Function, or secret changed.
- No Vercel Preview or deployment.
- No Merge is implied.
