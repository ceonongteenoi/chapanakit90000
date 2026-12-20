# V103.08 — Shared-Shell and Dependency Contract

Status: documentation-only, source-based design contract. Baseline: `main` at `6e4c34292fd606821857a7b3982891c6caeef0de`; `index.html` blob `50573ffb4a15c7172541e8dd2e0919308e80f91c`. This is not a Production certification and does not authorize runtime or database changes.

## 1. Purpose and decision

V103.07 identified shared-shell dependencies as a P0 prerequisite. This document traces the currently visible navigation, topbar, notification, route dispatch, drawer/modal, and shared-state paths in the reviewed source revision.

**Decision: retain the Production Admin-only staff-login gate.** Do not enable a non-Admin staff session until all shared-shell dependencies are removed from the broad bootstrap or are returned through a server-authorized, scope-bound contract. Client-side route checks and hidden navigation items are not security controls.

This review is source-based. It did not query live Supabase, access a Production session, inspect deployed RLS, or test deployed behavior.

## 2. Source evidence reviewed

- `index.html` lines 3188–3250: `NAV`, `renderNav()`, `renderTop()`, `render()`, `A.nav`, notification actions and user menu.
- `index.html` lines 2180–2310: member portal session restore/idle handling, staff logout and idle session handling, modal/drawer/popover primitives.
- `index.html` lines 4577–4685: normalized adapter resource list, projections, notification mapping, and shared-state hydration.
- `index.html` lines 1674–1689: mobile dock navigation markup.
- `index.html` lines 2698–2706: dashboard alert and recent-activity links.
- `index.html` lines 6490 onward: dedicated financial control and Admin Intelligence read models (Admin-only UI guards).

## 3. Shared-shell dependency inventory

| Surface | Current source behavior | Data/dependency exposure | Required V103 contract |
|---|---|---|---|
| Primary navigation | `NAV` defines route IDs, permission keys and badge callbacks; `renderNav()` calls `can()` and evaluates each badge | Badge callbacks read shared `S.apps`, `S.members`, `fin()`, `S.claims`, and `GAPS` | Route registry must be separate from data queries; each badge is a scoped server result or omitted |
| Topbar quick actions | `renderTop()` exposes intake and payment actions using `can('intake.scan')` and `can('fin.receive')` | Action visibility depends on client permissions; handlers may call separate workflows | Server reauthorizes every action and every target fund; UI visibility is not authority |
| Notification bell | Filters `S.notes` by member identity, role, or `all`; displays up to 12 records | Adapter maps notification outbox rows into shared note objects; current projection includes recipient IDs and title | Dedicated actor-bound notification query; only own recipient records; minimal fields; server-side read acknowledgement |
| Notification read-all | Iterates the currently loaded `S.notes` and marks matching notes read in local state before save | Client-side filtering and local save do not prove server-side recipient ownership | Server endpoint must derive actor and recipient scope, update only eligible records, and audit result |
| Notification navigation | `notifGo` finds a note in shared state and follows its `page` value through `A.nav` | A notification can request navigation; route check remains a client permission check | Resolve only allowlisted route identifiers; reauthorize route and resource on server; never accept arbitrary URLs or resource IDs as authority |
| User menu | Displays session identity/role and exposes settings only when client `can()` permits it; also links self-test, theme, logout | Profile display and client permission mapping are not server authorization | Identity must come from verified session/profile; security administration remains Admin-only |
| Route dispatcher | `A.nav` checks member-mode route restriction and matching `NAV` permission, then updates `ui.page` and renders | Unknown routes may fall through to dashboard renderer; route check uses client state | Explicit allowlist and deny-by-default route resolution; reject unknown or stale routes |
| Secondary route helper | `A.goto` sets tab state then delegates to `A.nav`; may schedule intake/self-test/track actions | Route and action are coupled; deferred action must not outlive session or authorization | Each action revalidates current session, capability, exact resource and fund assignment at execution time |
| Mobile dock | Static buttons use `data-act="nav"` and page identifiers | Separate navigation surface can drift from `NAV` route policy | Mobile and desktop must share one route registry and the same server-side authorization behavior |
| Dashboard alerts | Alert rows use `data-act="nav"` with a target page | Alert text and target route are derived from shared dashboard state | Alert query returns only authorized scoped alerts; target route is allowlisted and reauthorized |
| Dashboard recent activity | Shows audit-derived activity and links to audit route if `can('audit.view')` | Shared audit state can expose actor/action metadata in the dashboard | Dashboard activity must use minimized, scope-filtered DTO; full audit detail has separate capability and scope |
| Drawers | `openDrawer(html)` inserts caller-supplied HTML; `render()` reconstructs member, claim or application drawers from `ui.dw` | Drawer content may load sensitive member, beneficiary, claim or applicant fields | Drawer data must be fetched through a purpose-specific server DTO after authorization; closing/reopening cannot reuse stale privilege |
| Modals/popovers | Generic primitives accept HTML; notification and user-menu popovers render local state | Generic presentation primitive does not enforce data access | Callers own data authorization; no sensitive payload should be embedded in generic markup or stale popover state |
| Global event delegation | Shared `A` action registry handles `data-act` actions across screens | One delegated event surface can invoke actions outside the visible page | Action registry must have explicit action allowlist, session freshness, server authorization and negative tests |
| Session lifecycle | Staff idle timer and member portal timer clear separate session state | Staff and member modes have distinct session stores and event handlers | Keep member portal identity boundary separate; invalidate pending async actions on logout, timeout, role change or assignment revocation |

## 4. Route registry and permission contract

The current `NAV` array includes dashboard, executive, applications, members, finance, claims, reports, V86 control center, audit, Admin correction, settings and gap analysis. Other source sections insert or expose additional routes such as monthly collection, cloud/Supabase, integrity, financial control, Admin Intelligence, alerts, rules, permissions, account administration and member portal.

The route registry for future implementation must enumerate:

1. Primary routes, including dynamically inserted routes.
2. Nested tabs and settings subsections.
3. Drawer/modal entry points.
4. Print, CSV/export, download and share actions.
5. Topbar quick actions and dashboard shortcuts.
6. Background refresh, realtime and diagnostic actions.
7. Member portal routes and actions as a separate identity domain.

For each route/action record:
- Stable route/action ID and owning screen.
- Allowed session class (staff Admin, staff role, member portal, unauthenticated).
- Required capability.
- Required exact-fund assignment and tambon scope, where applicable.
- Server endpoint/RPC responsible for authorization.
- Resource and field projection.
- Whether the action reads, writes, exports, prints or changes workflow state.
- Denial behavior and audit requirement.

Do not infer access from route visibility, role labels, tambon equality, fund centrality, or possession of another fund assignment.

## 5. Notification contract

### 5.1 Current source mapping

The adapter currently selects notification outbox fields including `id`, `recipient_user_id`, `recipient_member_id`, `title`, `created_at`, and `status`, then maps them to local note objects. Topbar filtering is based on local session role/member identity.

This is not a sufficient authorization boundary for future multi-role use. A client-side predicate can be bypassed and the adapter's shared state is broader than a single recipient's notification view.

### 5.2 Required server contract

A future notification read contract must:
- Derive the actor from the verified server session, never from a client-supplied user ID, role or member ID.
- Return only notifications addressed to that actor under a server-defined recipient rule.
- Return a minimized projection: notification ID, safe title/summary, created timestamp, read state, and an allowlisted internal route key if needed.
- Exclude provider payloads, delivery secrets, message bodies, unrelated recipient identifiers and other users' records.
- Paginate deterministically and provide explicit completion metadata.
- Treat unread count as scoped data from the same authorization boundary.
- Make read-one/read-all operations actor-bound, idempotent where practical, and auditable.
- Revalidate notification ownership when opening a linked resource; a notification is not a capability token.
- Fail closed if actor, recipient mapping, pagination or projection validation is incomplete.

### 5.3 Required negative tests

- User A cannot list, count, mark read or navigate from User B's notification.
- A member cannot read staff-role or global operational notifications unless an explicit server policy permits it.
- A staff role cannot read notifications for another role merely by changing local session state.
- A revoked/expired session cannot mark notifications read.
- A notification linking to a restricted fund or application does not bypass the destination's authorization.
- Unknown route keys are rejected and never interpreted as arbitrary paths.

## 6. Badge and aggregate contract

Current navigation badge callbacks are calculated from shared browser state. The applications badge counts pending applications; the finance badge derives members with outstanding amounts through `fin()`; the claims badge counts submitted/verified/approved claims; the gap badge uses local diagnostic state.

These values must not be reused for non-Admin roles unless a server response declares:
- Actor and effective role/capability version.
- Exact fund/tambon scope and assignment version.
- Metric definition and source resources.
- As-of timestamp or snapshot identifier.
- Pagination/completeness proof.
- Whether zero means a complete zero or unavailable/restricted.
- Error/partial/stale state.

A missing or restricted badge should be omitted or explicitly marked unavailable. Never convert denied, partial, stale, capped or failed data into zero. Financial badges must not use global `fin()`, `balance()` or other shared-state aggregation as a substitute for server-scoped totals.

## 7. Drawers, modals, exports and event actions

A screen is not isolated merely because its primary renderer is scoped. Its dependency graph must include:
- Member, application, claim and payment drawers.
- Beneficiary and evidence/document views.
- Modal forms, confirmation dialogs and reason capture.
- CSV export, print views, receipt previews and file downloads.
- Search/filter suggestions and autocomplete.
- Bulk selection and bulk actions.
- Background refresh, realtime subscriptions and cached results.
- Cross-screen shortcuts, notification links and dashboard alerts.

For every entry point, require fresh authorization at the server boundary. For write actions, apply the existing V103 architecture requirements: exact-fund assignment, actor-bound idempotency, validation, append-only audit, and atomic authorization of every item in a multi-fund operation.

Do not put broad raw objects into DOM data attributes, hidden inputs, popover HTML, or client caches as a substitute for a scoped read.

## 8. Member portal separation

The source contains separate `mp*` member portal request/session functions and a legacy `V.portal` renderer. The portal session is held separately from the staff session and uses its own idle timeout. However, shared page rendering and shared state remain present in the same application shell.

Required boundary:
- Member portal requests must use the dedicated member session contract.
- Resolve the member identity server-side from that session.
- Return only that member's own records and minimum necessary fields.
- Never accept a member ID from the browser as proof of identity.
- Do not reuse the staff bootstrap, staff role, or staff fund assignments as member authorization.
- On logout/timeout, clear portal state and invalidate pending requests; do not leave sensitive drawer/modal content visible.
- Test that switching tabs, restoring a session, or using a stale staff session cannot cross the member/staff boundary.

## 9. Admin full-access regression and non-Admin deny-by-default tests

### Admin regression
- Admin retains all approved routes and cross-fund views.
- Sensitive cross-scope operations require reason and immutable audit evidence where specified.
- Admin Intelligence, Financial Control, Integrity and correction tools remain Admin-only.
- Existing Admin workflow and data are preserved; no data is silently filtered or rewritten.
- Admin badge and report totals are complete only when all required sources are complete.

### Non-Admin deny-by-default
- Direct invocation of every restricted `A.*` action is denied server-side.
- Typing a route ID or changing `ui.page` does not grant access.
- Replaying an old drawer/modal/action after role or fund-assignment revocation is denied.
- Altering client-side role, permission overrides, recipient IDs, fund IDs or tambon IDs does not grant access.
- A same-tambon but unassigned fund remains denied.
- A central fund remains denied without explicit assignment.
- Null-fund legacy records remain unavailable to non-Admin until reconciled.
- Partial or failed shared dependencies never produce complete totals, success badges or misleading empty states.
- Member portal cannot invoke staff routes or staff actions.

## 10. Implementation sequence and release gates

1. Freeze and approve the route/action inventory.
2. Build a route registry independent of the current global `S` state.
3. Define server-authorized notification and badge DTOs.
4. Trace every drawer, modal, export, print and background action to its data source and authorization boundary.
5. Add negative tests before enabling any non-Admin route.
6. Prototype one read-only, low-PII screen in a disposable isolated environment.
7. Verify Admin parity and scoped non-Admin behavior before considering a controlled Preview.
8. Obtain explicit approval before any Preview, Production login change, schema/RLS migration, write path, Merge or Deploy.

## 11. Open questions (not assumed)

- Which notification recipient classes are intended for each operational role?
- Should member-facing notices and staff operational alerts use separate endpoints/tables?
- Which dashboard badge definitions are business-approved and which are merely legacy convenience counts?
- Which dynamic routes are active in the deployed Production build versus repository-only or Preview-only code?
- Which shared drawer/action paths are reachable in the currently deployed runtime?
- Which report/print/export actions are approved for each staff role and exact fund assignment?

These decisions require owner confirmation or further source/runtime evidence; this document does not grant them.

## 12. Explicit non-authorization

**NO-GO** for non-Admin Production staff login, broad shared-state loader access, expanded notification visibility, financial/application/claim/evidence access, or writes.

This commit changes documentation only. It changes no runtime code, SQL, schema, migrations, RLS, Storage, Edge Functions, Auth, secrets, roles, fund assignments, member/payment records or Production data. No live Supabase query was performed. No Vercel Preview, Deploy or Production operation was initiated. No PR was created to avoid any possibility of an automatic Preview trigger. No Merge is requested or authorized.
