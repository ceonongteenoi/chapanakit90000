# V103.15 — Application Security-Boundary Negative Tests

## Status and scope

V103.15 adds negative checks against the disposable V103.13 PostgreSQL fixture. It does not change application runtime, Supabase, Production data, RLS, Auth, Storage, RPCs, Edge Functions, or secrets.

## Checks performed

- Authenticated fixture role has no direct SELECT/INSERT/UPDATE access to application rows, command ledger, history, audit, or outbox tables.
- PUBLIC cannot execute the command; the disposable authenticated role has only the explicit command EXECUTE grant.
- The command's public signature does not accept caller-supplied actor, role, or fund authority parameters.
- The command remains SECURITY DEFINER with an empty pinned search_path.
- The command derives its actor through auth.uid(), rather than an explicit actor argument.

## Important limitations

The fixture does not model the actual staff-to-fund assignment relation, role capability matrix, tambon scoping, or Production RLS. Therefore it cannot prove that a Registrar, Treasurer, Collector, Auditor, or other staff member is denied access to another fund or tambon. The current prototype has no explicit fund-assignment table and must not infer fund authority from tambon equality.

The bootstrap's auth.uid() is a local compatibility shim that reads a PostgreSQL session setting. It does not validate signed JWTs and cannot prove resistance to forged JWT claims. GoTrue, PostgREST, signed JWT verification, real Supabase grants/RLS, and service-role isolation remain untested.

The command's application_id input is an object identifier, not proof of authorization. A Production implementation must resolve actor identity from verified request context, then enforce a server-side active actor-to-fund assignment and capability for the exact target application before reading or mutating it. Caller-supplied fund IDs, role names, or tambon IDs must never grant authority.

Cross-application reads are not implemented by this fixture and are not asserted as tested. The no-direct-table-grants check is only a fixture-level guard; Production read paths still need privacy-minimized, server-enforced DTOs and scoped loaders.

## Required next security work

1. Define and validate the canonical staff-to-fund assignment and capability model.
2. Test forged/invalid JWT claims through a real Supabase-compatible Auth/PostgREST boundary.
3. Test cross-fund and cross-tambon reads and writes under every confirmed staff role.
4. Test function EXECUTE grants, table grants, RLS, and service-role isolation against a disposable Supabase stack or equivalent integration environment.
5. Only after those results, propose any Production implementation. No authorization policy should be inferred from this prototype.

## Release boundary

No PR, Vercel Preview, Merge, or Deploy was created. No Supabase Production resource or real data was accessed or changed. No user action is required at this stage.
