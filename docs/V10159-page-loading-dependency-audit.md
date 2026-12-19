# V101.59 — Page-level data loading dependency audit

**Status:** source-only inventory; no runtime behavior changed.  
**Base inspected:** `main` after V101.62 merge (`a9bca3146503064f0058c93213e2f3093c14da24`, 19 Dec 2026).  
**Purpose:** establish the dependency and safety boundary before attempting page-level/lazy data loading.

## Current load path

- `V67Adapter.load()` reads **17 normalized tables** in one `Promise.all()`: tambons, funds, members, member_funds, member_beneficiaries, applications, payments, claims, claim_beneficiaries, expenses, levy_rounds, levy_items, profiles, notification_outbox, audit_events, app_settings, and donations.
- Each table is read through `all()` in 500-row keyset/cursor pages, with a 20,000-row safety cap per table. PR #180 (V101.57) is merged; cursor progression and key validation are covered by the subsequent pagination hardening.
- The loader normalizes the complete result into one shared `S` object. `v67LoadIntoState()` replaces `S` and immediately calls `reindex()`.
- `reindex()` constructs shared maps for members, applications, funds, claims, payments by member/fund, expenses by fund, and claims by member.
- The common `render()` path renders the top bar and navigation before the active page, then runs shared post-render processing. A page's visible template is not its only data dependency.

## Preliminary page-to-state inventory

This records direct `S.*` references in page renderers. It is **not** a complete transitive call graph; shared helpers, navigation badges, actions, exports, drawers, and cross-page workflows still need auditing.

| Page | Direct state keys observed | Notes |
|---|---|---|
| dashboard | apps, audit, claims, members, settings | Latest renderer also reads funds, memberLinks, notes; not a minimal page load. |
| executive | apps, claims, exps, members, pays | Financial summary spans multiple datasets. |
| members | apps, audit, counters, funds, settings, views | Uses shared member indexes and cross-page detail helpers. |
| applications | apps, exps, pays, settings; latest renderer: apps, duplicateReviews, members | Review uses duplicate checks and member relationships. |
| finance | claims, funds, levies, members, pays, settings | Financial pages must not show partial totals as complete. |
| claims | claims, exps, funds, levies, members, pays, settings, apps, fund mapping diagnostics | Cross-links claims, expenses, levy rounds, payments, and members. |
| reports | audit directly | Report helpers may consume other collections; transitive audit required. |
| audit | audit | Verification requires complete, ordered audit events. |
| settings | apps, audit, createdAt, funds, members, settings, version | Admin integrity/configuration views span domains. |
| portal | apps, claims, counters, funds, lastBackup, members, notes, pays, settings | Member status crosses several collections. |
| permissions | members, pays, settings | Role summaries require scoped data checks. |
| import | apps, counters, funds, members, pays, settings | Validation and duplicate detection span collections. |
| alerts | apps, claims, members, settings | Alert generation reads cross-domain state. |
| rules | apps, members | Eligibility and duplicate logic uses shared membership state. |
| monthly | funds, members | Summary helpers may still depend on payment/levy state. |
| Admin Intelligence | separate `ADMIN_INTEL` state and allowlisted exact-count reads; shell still uses shared state | Direct metrics are separate from `S`, but the page is still rendered through the common shell and must not be treated as an isolated route. |

## Blocking dependencies and correctness risks

1. **Global shared state:** workflows assume `S` contains all collections. A partial payload can make a missing collection look empty, causing false zero counts, missed duplicate warnings, or incomplete reports.
2. **Global indexes:** `reindex()` expects arrays for members, apps, funds, claims, pays, and expenses. Partial loading needs explicit loaded/unloaded state; indexes must never be silently built from incomplete data.
3. **Shared render hooks:** top-bar/navigation badges, member drawers, post-render hooks, and action handlers can access data outside the active page.
4. **Financial completeness:** finance, claims, executive summaries, reports, and Admin Intelligence must show restricted/incomplete state when required data is unavailable. Never calculate plausible totals from partial data.
5. **Privacy projection mismatch:** the adapter comment says applicant data is excluded, but the current `v67_applications` projection includes `applicant_data`. Treat this as sensitive and review the exact minimum fields needed before changing load scope.
6. **Projection/mapper mismatch:** mapping code reads `legacy_meta` for funds, members, payments, claims, and levy rounds, while the current select allowlist does not request those columns. Do not add them blindly; verify schema, sensitivity, and actual consumer requirements first.
7. **Authorization and scope:** page-level fetching must preserve server-side RLS and role/tambon/fund boundaries. Hiding a page or omitting a fetch is not authorization.
8. **Failure behavior:** required table denied/failed must become an explicit restricted/error state; optional capability unavailable must be labelled unavailable. Never replace a failed required read with an empty array.

## Safe implementation sequence

1. Complete a transitive call graph for each page, including helpers, actions, drawers, exports, navigation badges, and modal workflows.
2. Classify collections as authentication/security-critical, globally shared, page-required, optional capability, or sensitive.
3. Define a typed load-state contract (`not-requested`, `loading`, `loaded`, `denied`, `failed`) so unloaded data cannot masquerade as empty data.
4. Keep a complete permission-filtered source for shared indexes or refactor every consumer before changing `S`.
5. Add tests proving no partial financial totals, no cross-tambon/fund leakage, no duplicate-check bypass, and correct retry/cancellation behavior.
6. Only then implement page-level loading behind a controlled feature gate, initially for a read-only low-risk page. Do not start with finance, claims, member enrollment, audit, or Admin Intelligence.
7. Compare screens and counts against current full-load behavior in a disposable test environment. No Production writes or migrations are needed for this audit.

## V101.62 — explicit per-table load-state contract

The current full-table loader now exposes diagnostic state for each of its 17 required tables through `V67Adapter.getLoadStatus()`:

- `not-requested`: no load attempt has started for the current diagnostic snapshot.
- `loading`: the current full-load attempt has requested the table.
- `loaded`: the table read completed and includes a `rowCount`.
- `denied`: the read error explicitly reports HTTP 401 or 403.
- `failed`: the read failed for another reason, or its explicit projection is missing.

Safety properties:
- All 17 tables remain required and are still requested through the existing `Promise.all` path.
- A failed or denied read still rejects the full load. It is never converted into an empty array.
- `v67LoadIntoState()` still awaits the complete adapter result before replacing global `S` and rebuilding indexes.
- The status snapshot is diagnostic only. It does not enable partial rendering, change authorization, or alter the data projection.
- Concurrent attempts only publish the latest attempt's diagnostic snapshot; earlier attempts cannot overwrite that snapshot.
- The existing applicant-data PII warning and all Supabase security boundaries remain unchanged.

This is a prerequisite for a future UI-level required/optional state contract, not yet page-level loading. No page fetch has been split and no runtime data access has been relaxed.

## Out of scope

- No changes to `index.html` or runtime behavior.
- No Supabase schema, RLS, Auth, Storage, Edge Function, or real-data changes.
- No Vercel Preview, Cloudflare deployment, merge, or Production deployment.
- This document is a prerequisite for safe implementation, not approval to perform it.


## V101.63 — transitive shared-shell and Admin Intelligence dependency audit

This is a source-level dependency refinement only. It does not change runtime behavior or authorize partial loading.

### Shared render path (applies before every staff page)

Verified in `index.html`:

- `render()` calls `renderTop()` and `renderNav()` before invoking the active `V[ui.page]` renderer.
- `renderTop()` reads `S.notes` to calculate recipient-specific unread notifications. Its action buttons are permission-gated, but the notification source is shared.
- `renderNav()` reads `S.settings.org`, `S.settings.sub`, and `S.lastBackup`. Navigation badges read `S.apps`, `S.members`, and `S.claims`; finance badge calculation calls `fin(m)`.
- After page HTML is inserted, `post()` runs shared post-render work: `mTable()` on the members page, `apBulk()` on the applications archive tab, `verifyChain(true)` on the audit page, and count animations on the view.
- If a member/claim/application drawer is open, `render()` invokes its drawer renderer after the page render. Those overlays are additional dependencies, not represented by the page's direct state references.

**Consequence:** a page-level fetch split cannot be implemented by changing only the active page renderer. At minimum, the shared shell, badges, post-render hooks, active overlays, and actions need an explicit data contract. Missing collections must remain distinguishable from legitimately empty collections.

### Admin Intelligence Center

Verified source behavior:

- Its metrics use the separate `ADMIN_INTEL` object, not the ordinary `S` collections for the displayed table counts.
- `adminIntelRefresh()` is gated to the application admin role, the production hostname, and an active Supabase session.
- It revalidates the Supabase user and active database profile, then reads exact row counts for a fixed allowlist of 20 tables using `HEAD` requests with `Prefer: count=exact` and `Range: 0-0`.
- A failed table count rejects the refresh; the UI clears the metric snapshot and displays an error rather than substituting zero.
- The common `render()` shell still runs before `V.adminIntel()`, so the page is not fully independent of global shell state.
- These exact-count requests are a separate path from the 17-table `V67Adapter.load()`; they do not make the legacy loader page-scoped and do not resolve the raw `applicant_data` exposure documented above.

**Safety boundary:** do not widen the allowlist or change the HEAD/count behavior as part of page-loading work. Do not interpret exact counts as proof that the user can read the underlying records. RLS and the explicit admin revalidation remain required.

### Revised implementation order

1. Preserve the full-load path until the shared shell, overlays, action handlers, and each page's transitive helper dependencies have explicit contracts.
2. Treat navigation badges and notification counts as first-class dependencies; either keep their source available or replace them with server-authorized, clearly stateful summaries.
3. Keep Admin Intelligence's independent count path separate from page-level record loading. Its metrics must remain unavailable on denied/failed reads, never shown as zero.
4. The first candidate for any future page-scoped read must be read-only and must not participate in enrollment, duplicate checks, finance, claims, audit-chain verification, or member identity decisions.
5. Before runtime work, add tests for shell rendering with unavailable data, active overlays, badge state, role/tambon scoping, and failure/retry behavior in a disposable environment.

No runtime files, Supabase objects, real data, Vercel Preview, or deployments are changed by this audit.


## V101.64 — shared-shell dependency regression contract

Added source-level regression coverage for the shared render dependencies identified in V101.63.

The tests assert that:
- Top bar and navigation continue to declare their notification, settings, backup, and badge data dependencies.
- The common render sequence remains top bar → navigation → active page → DOM insertion → post-render processing → active drawer.
- Members, application archive, and audit post-render hooks remain visible in the dependency contract.
- Admin Intelligence continues to use its independent allowlisted exact-count path and does not substitute failed counts with zero.
- Exact-count requests remain HEAD-only and fail closed when Supabase does not return a valid exact count.

These are regression guards, not a page-level loading implementation. No runtime source, Supabase objects, real data, or deployment configuration is changed.
