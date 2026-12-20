# V101.63 — Admin Correction Idempotency Implementation Readiness

## Implementation status
Feature branch: `feat/v10163-admin-correction-idempotency`

This branch adds a versioned Admin member-fund correction RPC and disposable PostgreSQL regression coverage. It does not apply SQL to Supabase Production, change real member/payment data, deploy an Edge Function, or create a Vercel Preview.

## Verified implementation choices

- Reuses the existing `public.v70_sync_operations` table; no new ledger table is introduced.
- Uses a reserved `amfc/` key namespace. Caller-supplied operation keys are 8–123 characters so the namespaced value remains within the existing 128-character column limit.
- Computes SHA-256 inside PostgreSQL over JSONB containing command/version, relationship ID, expected old member/fund IDs, target member/fund IDs, and the trimmed reason.
- Reserves the ledger row, locks/replays an existing row, performs the V101.60 one-use capability update, writes both audit events, stores the response, and marks the ledger completed inside one RPC transaction.
- Same actor/key/payload completed replay returns the stored JSONB response before checking the now-stale expected identity.
- Same key with a changed entity, operation, relationship, or payload hash fails with `OPERATION_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`.
- Pending and failed records return stable error codes. An exception rolls back the reservation, capability, business update, and audit events together; it does not persist a misleading failed record.
- The legacy six-argument RPC EXECUTE privilege is revoked from authenticated users when the V2 RPC is installed.
- The operation ledger remains inaccessible directly to anon/authenticated. The function is SECURITY DEFINER with an empty search_path and an explicit authenticated EXECUTE grant.

## Important retention constraint

The existing ledger sets `expires_at` to 30 days, but the unique constraint on `(user_id, operation_key)` remains in force after that timestamp. This implementation does not delete expired rows or permit key reuse. Any future archival must retain a durable deduplication tombstone.

## Test coverage wired into PostgreSQL 17 CI

- Exact V2 RPC signature, SECURITY DEFINER, trusted owner, empty search_path, and effective EXECUTE grants.
- Direct browser-role ledger access denied; legacy RPC no longer executable by authenticated.
- Successful correction and completed ledger response.
- Same-key/same-payload replay returns the exact stored response and adds no second row/command audit.
- Same-key/different-reason payload conflict.
- Forced command-audit failure rolls back the relationship update and ledger reservation.
- Two concurrent same-key/same-payload calls serialize to one completed ledger record and one command audit event.
- Two concurrent same-key/different-payload calls produce one winner, one stable conflict, one ledger record, and one command audit event.

## Release gate

CI uses synthetic fixtures in disposable PostgreSQL 17 with the repository's Auth compatibility shim. It is not full Supabase GoTrue/JWT/PostgREST/Storage integration and does not prove Production runtime behavior. Keep Production NO-GO until independent review and approved full Supabase integration evidence exist. No Merge, Preview, Deploy, or Production SQL is authorized by this implementation.
