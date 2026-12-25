# V103.18 — Authorization Enforcement Design and Screen/API Boundary Contract

Status: design contract only. No Production authorization, schema, RLS, Auth, RPC, Edge Function, Storage, or frontend changes.

## 1. Objective

Translate V103.16 (staff-to-fund assignment model) and V103.17 (role/capability matrix) into enforceable request boundaries. This is a control design, not evidence that the existing application currently enforces these controls.

The server must independently authorize every read, write, file operation, report, export, search, and lifecycle transition. Hiding a menu item or disabling a button is usability only and is never an authorization control.

## 2. Canonical request decision

For every staff request, evaluate all of the following on the server using trusted session and database state:

1. Authenticated, verified session; actor identity comes from the verified token/session, never request payload.
2. Active staff profile for that actor.
3. Explicit capability for the requested action/resource.
4. Active assignment to the exact fund containing the target resource.
5. Tambon scope, if the resource/action is scoped; it may only narrow the exact-fund assignment.
6. Resource lifecycle and business constraints (for example, application status, same-fund duplicate rule, and welfare-fund application prohibition).

Any missing, ambiguous, inactive, expired, revoked, future-dated, or mismatched condition returns deny. Do not fall back to role-name checks, profile default fund, client state, or permissive legacy behavior.

Admin: allow only through the explicit, audited Admin superuser capability. Do not trust an Admin boolean, role string, localStorage value, or UI route. Admin access still requires a verified active actor and audit record.

Member: use a separate self-service contract. A member session is not a staff session. Do not grant staff RPCs or broad fund queries to Member by default.

## 3. Enforcement-point inventory

| Surface | Required server enforcement | Required negative test |
|---|---|---|
| Initial application bootstrap / data loader | Return only records in authorized exact-fund and tambon scope; resolve capability before selecting data | No assignment, wrong fund, wrong tambon, inactive profile |
| Dashboard and aggregate counters | Aggregate only authorized rows; do not leak counts for inaccessible funds | Cross-fund count inference |
| Member and application search | Apply authorization before filtering, ranking, pagination, or total-count calculation | Search by known foreign-fund ID or personal identifier |
| Application detail | Authorize the application’s persisted fund and tambon, not a client-supplied fund | Change URL/ID to foreign application |
| Create/update/submit/review/approve/reject/cancel | Use the atomic command boundary; derive actor and authority server-side; validate state transition and version | Direct RPC/API call without capability or assignment |
| Collection/payment entry | Separate collection capability and exact fund assignment; enforce amount and record ownership rules | Application-only role attempts collection or wrong-fund payment |
| Receipt lookup and receipt generation | Authorize underlying collection and fund before rendering or numbering | Guess another fund’s receipt ID |
| Reports and dashboard exports | Re-run scoped authorization server-side; never trust client filters as access constraints | Remove/alter fund filter; request export directly |
| Attachments, ID-card images, signatures, payment proof | Authorize parent record and evidence purpose before issuing a short-lived access path | Guess storage key or reuse another fund’s evidence reference |
| Timeline, audit, and lifecycle history | Restrict to authorized parent resource; protect audit from client writes | Read foreign history or insert forged audit event |
| Staff directory and assignment management | Dedicated administration capability; validate target staff, fund, scope, dates, and audit reason | Non-admin grants self/other an assignment |
| Self-service eligibility/check | Separate minimal-data endpoint; return only the permitted member result | Enumerate identities or infer membership of unrelated persons |
| Notifications and LINE delivery | Authorize source event before enqueue; payload contains minimum necessary information | Forge event or send another fund’s details |
| Background jobs / scheduled tasks | Use explicit service identity and narrowly scoped job authority; no implicit human Admin | Invoke job path as ordinary user |

This table defines required boundaries; it does not assert that every surface has already been located or wired in the current runtime. A follow-up source trace must map each existing handler, query, and storage call to these rows before implementation.

## 4. Required request/response behavior

- Unauthenticated: reject without disclosing whether the resource exists.
- Authenticated but unauthorized: return a consistent authorization failure; do not return partial PII or foreign-resource metadata.
- Authorized but invalid lifecycle transition: return a business-rule conflict, not an authorization success.
- Authorized but stale version: return a version conflict and require reload/reconciliation.
- Same-fund duplicate: reject according to the atomic command contract.
- Cross-fund possible duplicate: warning only, with no unrelated personal data disclosure.
- Welfare collection-only fund application action: reject regardless of staff role.
- Storage access: resolve parent record and permission before issuing a time-limited signed URL; never expose permanent object keys as a substitute for authorization.

## 5. Client responsibilities (not security boundaries)

The client may:
- Hide unavailable navigation and actions after receiving server-resolved capabilities.
- Show the active fund/scope and explain why an action is unavailable.
- Refresh capability state after sign-in, role/assignment change, and session refresh.
- Handle 401/403/409 responses without silently falling back to local data.

The client must not:
- Decide authority from localStorage, cached role strings, URL parameters, or form fields.
- Treat a successful page load as permission for later writes.
- cache sensitive records across fund switches or user sign-out.
- use the old local-only save path as a fallback for Production writes.
- add application writes to a generic sync allowlist without preserving the atomic command, authorization, idempotency, audit, and outbox invariants.

## 6. Mandatory adversarial verification

For every surface in section 3, test at least:
1. No assignment.
2. Assignment to another fund.
3. Revoked, expired, and future assignment.
4. Inactive profile.
5. Capability missing.
6. Tambon mismatch where applicable.
7. Client spoofing actor, role, Admin, fund, and tambon.
8. Direct API/RPC invocation bypassing the UI.
9. Cross-fund record, count, search, export, and evidence access.
10. Member session attempting staff-only access.

Test both allowed and denied cases using synthetic fixtures. Include a regression test that an authorized request continues to work, so deny-by-default does not accidentally disable approved workflows.

## 7. Evidence required before implementation or Production

- A complete source-to-screen mapping for every existing page, query, mutation, RPC, Edge Function, Storage access, report/export, and background task.
- An approved role/capability matrix for all non-Admin roles.
- Verified Auth/JWT/PostgREST integration tests against an isolated Supabase-compatible environment.
- RLS/grant tests proving direct table access cannot bypass the command layer.
- Storage policy and signed-URL tests for every evidence category.
- Read-path and aggregate leakage tests, not only write-command tests.
- Observability: denied request audit metadata without logging ID-card numbers, passwords, tokens, or unnecessary PII.
- Rollback and migration plan that preserves existing real data.
- Explicit user approval before any live schema, policy, function, or application change.

## 8. Known boundaries inherited from prior audits

- The V103.11 audit found Production application writes were not enabled through the legacy save path and the generic sync client allowlist did not include application writes. Do not bypass that finding by simply broadening the allowlist.
- V103.12 defines the atomic application command invariants; preserve them.
- V103.13–V103.15 tests use disposable PostgreSQL and a local Auth shim. They do not prove real Supabase JWT, RLS, PostgREST, or Storage behavior.
- V103.16 and V103.17 are proposals and decision records, not grants or deployed authorization.

## 9. Non-goals

No Production or Preview operation; no PR; no Merge; no Deploy; no live Supabase query or mutation; no role grant; no test or real data deletion; no change to receipt numbering or application form content.
