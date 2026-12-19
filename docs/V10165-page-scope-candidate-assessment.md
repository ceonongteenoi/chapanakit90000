# V101.65 — Page-scoped loading candidate assessment

**Status:** source-only assessment; no runtime changes.
**Base:** `main` after V101.64 / PR #188.
**Purpose:** identify a genuinely safe first page for a future page-scoped read without weakening shared-shell correctness, role/tambon/fund scope, privacy, or financial completeness.

## Decision

**No page is approved as a first page-scoped data-loading candidate yet.** The current common render path still requires shared global state before and after every page renderer. A page with no direct `S.*` references is not independent if its navigation, post-render hooks, active drawer, or actions still read the full shared state.

Keep the existing 17-table full-load path unchanged until the shared-shell contract and transitive action/overlay dependencies are redesigned and tested.

## Evidence from current source

### Common shell remains a hard dependency

For every staff page, `render()` runs `renderTop()` and `renderNav()` before the active page renderer, then inserts the page HTML and runs `post()`. It can also render an active member, claim, or application drawer.

- `renderTop()` reads `S.notes` and `S.settings.theme`.
- `renderNav()` reads `S.settings.org`, `S.settings.sub`, `S.lastBackup`; navigation badges read `S.apps`, `S.members`, and `S.claims`, with finance calculations through `fin(m)`.
- `post()` runs `mTable()` on members, `apBulk()` on the application archive, `verifyChain(true)` on audit, and count animations on the inserted view.
- Open drawers are rendered after the active page and bring their own data dependencies.

Therefore, an apparently static page renderer cannot currently avoid the shared data load.

## Candidate assessment

| Candidate | Direct renderer state | Transitive / operational dependencies | Decision |
|---|---|---|---|
| `gap` | No direct `S.*`; reads static `GAPS` and local `ui.g` filters | Shared shell and `post()`; its “ตรวจระบบ” action calls `A.selfTest()`, which inspects members, applications, funds, payments, expenses, claims, levies, audit and schema state. | **Reject for now.** Static display is not an isolated route; the prominent diagnostic action requires the complete state. |
| `rules` | No direct `S.*`; reads `AF` constants | Static policy/form content is tied to legacy application constants (including edition and benefit/exclusion tables). | **Reject as first candidate.** Accuracy against the current approved original application/rules has not been re-established; do not treat legacy constants as authoritative. |
| `paperform` | No direct `S.*`; reads `AF` constants | Intake/paste/reader actions and eligibility/form workflows; current application-format requirements must be preserved. | **Reject.** It participates in application intake and eligibility-related workflows. |
| `golive` | No direct `S.*`; static informational markup | Not present in the primary `NAV`; its route/access path is not established as a routinely used independent page. | **Not useful as the first candidate.** It offers no meaningful page-scoped data-load benefit while the shared shell remains. |
| `cloud` | No direct `S.*` in the renderer | Admin-only Supabase diagnostics, live session/profile checks, read-only exact counts, and controls that can enable legacy sync. | **Reject.** Security-sensitive admin and connection workflows. |
| `adminIntel` | Uses separate `ADMIN_INTEL` state for metrics | Admin/production/session gates and exact-count reads; common shell still runs. | **Reject.** Keep its separate fail-closed count path unchanged. |
| `members`, `applications`, `finance`, `claims`, `audit`, `reports`, `executive`, `monthly`, `portal`, `settings`, `import`, `alerts`, `rules` | Varying direct or indirect state usage | Membership/eligibility/duplicate decisions, financial totals, claim decisions, audit integrity, PII, or cross-domain reporting. | **Reject.** High-impact correctness or privacy boundaries. |

## Required prerequisites before reconsidering

1. Define an explicit shared-shell bootstrap contract for notification count, theme, organization labels, backup metadata, and navigation badge state. Each item must distinguish loaded, empty, denied, and failed; no failed read may become zero.
2. Remove hidden dependence on a globally complete `S` object from shared render hooks, overlays, and action handlers, or retain a separately complete, permission-filtered shared source.
3. Build a transitive dependency inventory for the proposed page, including every helper, action, drawer, export, navigation transition, and post-render hook.
4. Preserve server-enforced RLS and role/tambon/fund scope. A client route or omitted fetch is not authorization.
5. Keep PII-bearing `applicant_data` behind a narrow server-side authorization + append-only audit transaction. The existing DTO mapper alone is not an authorization boundary.
6. Prove required-read failure behavior, retry behavior, role/tambon isolation, and “no plausible partial totals” in a disposable environment before changing runtime loading.
7. Only after these gates pass, select a low-risk read-only page and compare its output against the current full-load implementation.

## Explicitly unchanged

- No changes to `index.html` or runtime behavior.
- No Supabase schema, migration, RLS, Auth, Storage, Edge Function, or real-data changes.
- No Vercel Preview, deployment, or Production changes.
- No change to the 17-table full-load behavior.
