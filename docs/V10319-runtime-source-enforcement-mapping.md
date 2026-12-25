# V103.19 — Runtime Source-to-Enforcement Mapping (Repository Audit)

Audit baseline: `main` at `ec0e42fc9a9ee5d370262a652ae5e3d3f69c3096` (2026-12-20).
Scope: repository source inspection only. This is not a live Production deployment inspection and does not prove the deployed Edge Function version matches this source.

## 1. Executive findings

The current source has some meaningful controls, but the end-to-end authorization model proposed in V103.16–V103.18 is not yet implemented as one consistent boundary.

1. The application-read Edge Function authenticates the caller, checks an active profile, and applies a small role/override gate. It uses the caller JWT for the application query, so Postgres RLS remains the row-scope authority. The handler itself does not resolve an exact fund assignment or tambon scope, and its query has no explicit fund/tambon predicate. The actual row boundary therefore depends on the deployed RLS policies.
2. The v70-sync Edge Function validates the caller JWT and active profile. It creates a service-role client for identity/profile lookup and the sync-operation ledger, then performs business-table writes through a second client carrying the caller JWT. This preserves the possibility of RLS enforcement on the write, but the Edge Function itself does not resolve capability plus exact-fund assignment before dispatching the write.
3. Server-side v70-sync declares an `application` entity in its table map, but the browser transport's allowlist excludes `application`. A client-side allowlist is not a security boundary; direct endpoint calls still reach the server handler and rely on server validation and database RLS. Application writes must remain disabled until the dedicated atomic command and authorization design are implemented and tested.
4. The main-branch `index.html` is explicitly titled V100 Preview / Development Only. It contains a normalized-data adapter and a prepared sync transport, but the transport is deliberately not wired to business forms. The adapter comment explicitly identifies a broad application PII read. It must not be treated as a production-safe application client.
5. The browser's Production guard blocks its localStorage save path, but that does not prevent sensitive rows from being fetched into browser memory. The source also contains a Development/local persistence path. Local persistence and in-memory exposure are separate concerns.

## 2. Source evidence

### 2.1 Browser application shell — `index.html`

| Location | Observed source behavior | Security interpretation |
|---|---|---|
| Lines 1–5 | Document title identifies V100 Preview (Development Only) | Do not infer this file is the currently deployed Production UI. |
| Line 1936 | `save()` immediately returns false when `APP_IS_PRODUCTION`; otherwise serializes full `S` to localStorage | Production local persistence guard exists in this source; Development/local mode can persist the whole state. |
| Line 3338 onward | `saveApp(status)` collects application form data and validates it | This is a browser workflow, not an authorized server write by itself. |
| Lines 4515–4534 | `v70SyncRequest` checks a client allowlist containing member/payment/expense/claim/member_fund/beneficiary/donation, not application | UI transport currently excludes application writes; never rely on this as endpoint authorization. |
| Lines 4537–4687 | `V67Adapter` reads normalized tables through REST with caller session and explicit column lists | Client-side read scope depends on database RLS and the selected projection. |
| Line 4619 | Application projection includes `applicant_data` JSONB | Broad PII projection is explicitly flagged in adjacent source comments; do not treat read-only as privacy-safe. |
| Lines 4687 onward | `v67LoadIntoState()` assigns adapter result to shared application state | Data fetched by the browser enters client memory; a localStorage guard does not minimize this exposure. |

### 2.2 Application-read Edge Function — `supabase/functions/application-read/handler.ts`

| Location | Observed source behavior | Security interpretation |
|---|---|---|
| Lines 14–15 | Detail roles are Admin/Registrar; Executive/Auditor are routed to a separate summary-only service which currently returns 503 | Some role separation exists; Executive/Auditor summary capability is not operational here. |
| Lines 18–31 | Admin returns allowed directly; Registrar uses `applications.read` override, defaulting to true if no override exists | This is a role default, not the approved explicit capability + assignment intersection from V103.17. |
| Lines 93–110 | Requires Bearer token, creates caller-JWT client, validates token with `auth.getUser`, reads active profile | Authentication and active-profile checks exist. |
| Lines 135–139 | Selects summary columns from `v67_applications`, orders and limits; no explicit fund/tambon filter in the handler | The handler delegates row-level scope to RLS. Verify deployed policies; do not assume fund assignment is enforced by this function. |
| Lines 4–5 | Sends `Cache-Control: no-store` and `Vary: Origin` | Useful response-cache hardening, not a substitute for authorization. |
| Lines 47–60 | Requires explicit allowed origins and rejects disallowed browser origins | CORS is a browser boundary only; it does not authenticate callers or authorize rows. |

### 2.3 Generic write Edge Function — `supabase/functions/v70-sync/index.ts`

| Location | Observed source behavior | Security interpretation |
|---|---|---|
| Lines 17–25 onward | Server-side entity table map includes `application` with insert/update fields | The server endpoint knows an application entity even though the browser transport does not expose it. |
| Lines 165–177 | Uses service-role client to validate caller token and load `user_id, app_role, is_active, tambon_id` | Identity and active-profile check exist; no staff-fund assignment or action capability is selected here. |
| Lines 214–241 | Writes/reads `v70_sync_operations` using service-role client, keyed by actor and operation key | Ledger is separate from the business write transaction; it is not an atomic application command ledger. |
| Lines 243–247 | Creates a second Supabase client carrying the caller JWT | Business-table write is attempted under caller identity rather than service-role bypass. |
| Lines 314 onward | Insert/update/delete dispatches through `userDb.from(table)` | Database grants/RLS are decisive for the business-row write. Edge-level capability/fund resolution is not visible in this handler. |
| Lines 342 onward | Marks ledger completed after the business write; separate failure can leave a written row with unresolved ledger status | Retain the V103.12 requirement for one atomic command transaction; do not route application writes through this generic path. |

## 3. Runtime enforcement map

| Surface | Source location | Existing control | Gap / next evidence required |
|---|---|---|---|
| Application summary read | application-read handler | JWT, active profile, role/override, caller-JWT RLS | Prove exact fund assignment/tambon row scope in deployed RLS; add capability resolution and scope-specific tests. |
| Application detail / PII | index adapter and legacy review UI | Explicit projection; comments flag raw applicant_data | Replace broad client PII read with purpose-specific DTO and audited server read. |
| Application create/update | saveApp + v70-sync table map | Browser validation; app entity in server map; caller-JWT write client | Keep disabled; implement dedicated atomic command with actor, capability, exact fund assignment, duplicate guard, audit/history/outbox. |
| Member/payment/expense/claim writes | v70-sync | JWT validation, active profile, payload allowlists, caller-JWT writes, DB RLS | Trace each deployed policy and exact fund/tambon authorization; generic sync ledger is not atomic with row mutation. |
| Browser local persistence | index save() | Production guard; localStorage in non-Production path | Minimize client state and PII retention; verify logout/cache/undo behavior separately. |
| Search, aggregate, report, export | not proven by this focused trace | No complete endpoint mapping established | Inventory every query and export path before claiming enforcement. |
| Storage/evidence access | not proven by this focused trace | No end-to-end handler/policy trace in this audit | Trace parent-record authorization, bucket policies, signed URLs, retention, and cross-fund negative tests. |
| Staff assignment administration | not proven by this focused trace | V103.16 proposal only | Locate all assignment mutation paths and require dedicated capability + audit. |
| LINE/background jobs | not proven by this focused trace | V103.18 design only | Trace service identities and event-origin authorization. |

## 4. Priority remediation sequence

### P0 — keep the current safety gates
- Keep application writes disabled in the browser transport.
- Do not add `application` to the generic sync client allowlist.
- Do not broaden service-role usage to business-table writes.
- Do not deploy the current preview shell or broad PII projection as the Production application UI.
- Do not assume that a handler-level role check proves fund/tambon scope; verify the actual deployed RLS policy and tests.

### P1 — close the application read boundary
- Define purpose-specific DTOs for queue summary, Registrar review, and any approved Admin view.
- Resolve capability and exact-fund assignment server-side before query execution.
- Keep caller identity verifiable and audit access to sensitive application fields.
- Add negative tests for wrong fund, wrong tambon, revoked assignment, inactive profile, and direct endpoint invocation.
- Avoid sending full `applicant_data` to the browser unless a specific approved screen requires the exact fields.

### P2 — implement the atomic application command
- Use the V103.12 transaction contract, not v70-sync's separate ledger.
- Derive actor from verified session; reject client authority fields.
- Lock and validate application version, fund, applicant identity, duplicate rule, lifecycle transition, and assignment within one transaction.
- Write history, audit, idempotency result, and outbox atomically.
- Keep Welfare Fund application actions denied.

### P3 — complete other surfaces
- Trace and test member, payment, claim, expense, receipt, report/export, storage evidence, audit/history, staff assignment, notification, and scheduled-job paths.
- Include allowed and denied tests for every route; include row counts and aggregates to detect cross-fund inference.

## 5. Limitations and non-claims

- This is a source audit of the repository's main branch at the commit stated above, not a live Supabase or deployed Edge Function audit.
- The use of caller-JWT clients suggests RLS is intended to constrain rows, but this document does not certify any specific deployed policy.
- The service-role client in v70-sync is used for token/profile lookup and sync ledger operations in the inspected source; business writes use the caller-JWT client.
- No database, Auth, RLS, Storage, Edge Function deployment, frontend runtime, Production data, or Vercel Preview was changed.
- No PR was opened and no Merge/Deploy was performed.
