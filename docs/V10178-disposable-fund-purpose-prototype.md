# V101.78 — Disposable fund-purpose boundary prototype

Status: isolated test prototype only; not a production migration or authorization implementation.

## Scope

- Adds a disposable PostgreSQL SQL fixture under \`tests/postgres/\`.
- Models the proposed \`membership\`, \`collection_only\`, and \`unclassified\` purpose vocabulary.
- Uses synthetic identifiers only. No actual F1–F5 mapping is assumed.
- Demonstrates that a collection-only fund remains usable through a separate fund-level collection path while member enrollment, member-linked payments, claims, and application fund selections are rejected.
- Demonstrates fail-closed handling for unclassified, unknown, inactive, and malformed application fund references.
- Models Admin as subject to the same purpose invariant; the purpose predicate is deliberately independent of role.

## Important limitations

This is a behavioral prototype in an isolated schema, not an integration test of the current Supabase tables, RLS policies, Sync endpoint, or deployed Edge Function. It does not prove that Production is protected. It does not resolve the historical payment/claim eligibility decision: the fixture explicitly models ended membership as eligible for historical payment, solely to make that assumption visible and testable.

Before any implementation:
1. Confirm F1, F2, and F3 individually.
2. Decide whether ended relationships permit arrears payments and claims for covered periods.
3. Decide whether draft applications may temporarily contain unclassified selections.
4. Design transactionally atomic business-write plus operation-ledger completion.
5. Convert the prototype into migration-level tests and disposable JWT tests against actual Postgres policies/triggers.

No migration, schema, RLS, grants, Auth, Storage, RPC, Edge Function runtime, Production data, Preview, or Deploy changes are included.
