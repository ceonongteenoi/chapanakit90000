# V101.91 — Disposable atomic PII read-and-audit prototype

## Status

A synthetic PostgreSQL 17 fixture is wired into the existing V101 runtime workflow. It is a transaction-boundary prototype only. It is not a Supabase JWT/PostgREST integration test, not a Production migration, and not authorization approval for the live PII endpoint.

## What the fixture exercises

- Actor identity is resolved inside the function using the test environment's `auth.uid()` shim.
- Active Admin can review the synthetic application across tambons.
- Active Registrar with an explicit `applications.read=true` override can review an application in the same tambon.
- Denials cover explicit false, missing effective permission, different tambon, inactive profile, Executive, and Auditor.
- The SECURITY DEFINER function has an empty search_path, fixed application UUID lookup, fixed DTO projection, and PUBLIC EXECUTE revoked.
- A successful read appends a `PII_READ` event before returning the DTO, using the existing `v67_audit_chain` advisory-lock namespace and SHA-256 field serialization pattern.
- Audit metadata contains only fixed schema/purpose labels; synthetic phone, ID card, address, health, signature, and beneficiary values are checked for leakage.
- An injected audit append failure must abort the call and leave no partial audit event.
- The whole fixture ends with ROLLBACK; synthetic roles, schema, rows, and function do not persist.

## Important limits

- The bootstrap `auth.uid()` is a test shim backed by a request setting. It does not validate JWT signatures or reproduce GoTrue/PostgREST request context.
- The fixture's profile/permission model is intentionally narrow: it exercises explicit Registrar allow/deny, not every production role-default and permission-override branch.
- The SECURITY DEFINER fixture uses a disposable owner and synthetic tables. It does not prove the exact Production owner/grants/RLS bypass behavior.
- The DTO is a small SQL projection and is not yet wired to the TypeScript review DTO or frontend.
- Concurrent PII_READ hash-chain serialization, production audit table constraints, and live PostgREST direct-call behavior remain unverified.

## Release gate

Do not create or apply a Production migration, deploy an RPC/Edge Function, or wire the frontend based on this prototype. Before implementation, run a disposable Supabase integration suite with real JWTs and actual RLS/catalog behavior; verify auth.uid preservation, exact production permission semantics, function ownership/grants/search_path, audit append failure rollback, concurrent chain writes, and unauthorized direct RPC calls. Keep PII review disabled until every gate passes.
