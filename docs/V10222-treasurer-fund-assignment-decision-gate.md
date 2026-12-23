# V102.22 — Treasurer Fund Assignment Decision

## Decision
Selected: **Option B — Explicit per-user fund assignments**, approved by the project owner on 2026-12-23.

A Treasurer may access only active funds explicitly assigned to that user by an Admin. A user may have multiple assigned funds, and a fund may have multiple assigned Treasurers. Assignment does not automatically grant access to other funds in the same tambon.

## Scope boundary
- The user's active profile tambon remains a mandatory boundary for Treasurer assignments and access.
- Admin may assign a Treasurer only to a fund in that Treasurer's profile tambon.
- Cross-tambon assignment and access are denied by default. Any future central/multi-tambon portfolio capability requires a separate explicit business decision and separate permission.
- Unassigned same-tambon funds are denied; tambon membership alone never grants Treasurer access.
- Central funds are not implicitly included. This decision does not grant central-fund access.
- Admin retains the existing separately audited cross-tambon authority.
- Permission overrides may narrow permissions but must never widen the fund-assignment boundary.

## Required model (design; not yet deployed)
Create an authoritative user-to-fund assignment relation with, at minimum:
- immutable assignment identifier;
- user/profile identifier;
- fund identifier;
- active/revoked state;
- created-by Admin identifier and timestamps;
- revoked-by Admin identifier, timestamp and reason;
- unique active assignment per user/fund pair (enforced transactionally);
- audit history for grant, revoke and attempted invalid scope changes.

Admin UI must support assigning multiple funds to one Treasurer, multiple Treasurers to one fund, revocation, and a clear effective-access preview. Revocation must take effect on the next request.

## Authorization requirements
- All reads and writes must enforce the assignment server-side through RLS and/or trusted server-side functions.
- Never trust client-supplied user id, role, tambon id, fund id, or assignment state as proof of authorization.
- Resolve the target fund from canonical database relationships (e.g. payment -> member/fund or levy item -> levy round -> fund).
- Treasurer access requires: active Treasurer role, relevant effective permission, active assignment to the canonical fund, active fund, and matching profile/fund tambon.
- Unassigned same-tambon funds are denied.
- Cross-tambon funds are denied.
- Central funds are denied unless a later separate capability explicitly authorizes them.
- Revoked or inactive assignments are denied immediately.
- Admin assignment/revocation actions require reason and immutable audit.
- No payment-proof access is enabled merely by recording this decision; the separate role/operation permission matrix remains a release gate.

## Required tests (synthetic actors and funds only)
1. assigned active same-tambon fund is allowed;
2. unassigned same-tambon fund is denied;
3. cross-tambon assignment and access are denied;
4. central-fund access is denied;
5. multiple assigned funds and multiple Treasurers per fund work;
6. revocation blocks the next request;
7. inactive fund blocks access;
8. forged client-supplied fund/tambon/role/assignment values cannot widen scope;
9. permission overrides cannot bypass assignment scope;
10. Admin grant/revoke requires reason and produces immutable audit;
11. assignment lifecycle is idempotent and concurrent duplicate grants cannot create duplicate active rows.

## Release gates
This is an approved authorization design, not an implementation or Production change. Implement only in an isolated Git branch first. Do not create a Supabase development branch or incur new compute costs without cost approval. Do not apply migrations, alter RLS/Auth/Storage, read/write Production data, merge, Preview or deploy without the applicable explicit approval. Payment-proof authorization remains disabled until its separate role/operation matrix and integration tests are complete.
