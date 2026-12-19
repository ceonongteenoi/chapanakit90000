# V101.66 — Shared Shell Bootstrap Contract

**Status:** design contract only; not implemented in runtime.
**Base:** `main` after V101.65 / PR #189.
**Purpose:** specify the minimum shared-shell state and failure semantics that must be resolved before any page-scoped read is attempted.

## Decision

Do not change the current 17-table full-load path in this work. The contract below is a design target, not a new endpoint, DTO, permission system, or approval to change Supabase.

The shared shell must not infer that an omitted, denied, failed, or not-yet-loaded dataset is empty. A badge may display zero only when its exact authorized source has successfully returned a complete result for the declared scope and snapshot.

## Current shared-shell consumers

Verified in `index.html`:

| Consumer | Current dependency | Current behavior | Contract requirement |
|---|---|---|---|
| Top-bar notification dot | `S.notes`, current member or staff role | Filters notifications addressed to the member, role, or all; counts unread | Recipient-scoped unread state; distinguish loaded-zero from unavailable |
| Notification popover | `S.notes` | Shows first 12 matching notifications and read state; clicking marks one read; “read all” marks matching notifications read | Must provide only notifications visible to the authenticated recipient; read actions must use an authorized server-side mutation path, not a client-only snapshot update |
| Theme control | `S.settings.theme` | Toggles theme, calls audit/save, rerenders top bar | Separate presentation preference from authorization or operational settings; persistence contract must be identified before moving it |
| Sound control | local `sound` plus `S.settings.sound` | Toggles sound and rerenders | Treat as a presentation preference; do not require loading operational tables |
| Organization footer | `S.settings.org`, `S.settings.sub` | Displays organization and subheading | Return only approved display strings; failure must be visibly unavailable, not silently replaced with misleading defaults |
| Backup footer | `S.lastBackup` | Displays last backup timestamp or “not backed up” | Distinguish verified “none” from unavailable/unknown; do not infer backup success from missing metadata |
| Applications badge | `S.apps` | Counts pending applications | Must be computed under authenticated role/tambon/fund scope and represent the complete pending set |
| Finance badge | `S.members` + `fin(m)` | Counts normal-status members with positive owed amount | **Not safe to replace with a simple count yet.** Requires proof that the complete membership/payment/levy/fund calculation and scope are preserved |
| Claims badge | `S.claims` | Counts submitted, verified, or approved claims | Must be scoped and complete; a failed read cannot become zero |
| Quick actions | session + `can('intake.scan')` / `can('fin.receive')` | Shows intake and receive-payment shortcuts | Visibility is presentation only. Every action must independently enforce server authorization |
| User menu | session, role, `can('settings.manage')` | Displays identity/role and settings shortcut; exposes self-test | Role display must come from revalidated profile; menu visibility is not an access boundary |
| Navigation | `NAV`, `can(permission)`, badge callbacks | Hides unauthorized links and computes badges | Navigation metadata may be static; permission decisions must remain grounded in the revalidated session/profile and server-side RLS |
| Post-render and overlays | active page, `ui.dw`, global indexes and full `S` | Runs member table, application bulk actions, audit verification, counters and active drawers | These are not part of a minimal shell bootstrap. They remain blocked from page-level splitting until their dependencies are independently contracted |

## Proposed logical bootstrap shape

This is a conceptual shape only. Do not implement it as a client-trusted authorization token or create a new endpoint without explicit approval.

```ts
type LoadState<T> =
  | { status: "not-requested" }
  | { status: "loading" }
  | { status: "loaded"; value: T; asOf: string }
  | { status: "denied"; reasonCode?: string }
  | { status: "failed"; retryable: boolean };

type ShellBootstrap = {
  session: LoadState<{
    principalId: string;
    role: string;
    tambonScope: string[];
    fundScope: string[];
    // Display/permission context from a revalidated profile.
  }>;
  notifications: LoadState<{
    unreadCount: number;
    items: Array<{
      id: string;
      text: string;
      at: string;
      read: boolean;
      page?: string;
    }>;
  }>;
  organization: LoadState<{ name: string; subtitle: string }>;
  backup: LoadState<{ lastVerifiedAt: string | null }>;
  badges: {
    pendingApplications: LoadState<{ count: number }>;
    overdueMembers: LoadState<{ count: number }>;
    activeClaims: LoadState<{ count: number }>;
  };
  preferences: LoadState<{ theme?: string; sound?: boolean }>;
};
```

The TypeScript block is illustrative. It does not assert that all these fields currently exist in a single source or that all are safe to expose through one request.

## State semantics

- `not-requested`: no attempt has been made. Never render as zero, empty, “none”, or “not backed up”.
- `loading`: show a neutral loading state; do not reuse a stale number as if current unless it is explicitly labelled stale with its timestamp.
- `loaded`: a complete result has been returned for the declared principal and scope. Only this state may display a definitive zero or empty list.
- `denied`: show restricted/unavailable state. Do not retry automatically with broader credentials or a different endpoint.
- `failed`: show unavailable/error state and a controlled retry affordance where safe. Never coerce to an empty array or zero.
- A response with an unknown scope, missing scope metadata, partial pagination, stale session, or invalid shape is not `loaded`.

## Scope and authorization requirements

1. The authenticated user and active `v67_profiles` record must be revalidated before a shell snapshot is considered usable.
2. Role, tambon scope, fund scope, and permission overrides must be derived from the authoritative profile and enforced by server-side RLS or a narrowly authorized server function.
3. A count endpoint must not reveal cross-tambon or cross-fund aggregates unless that scope is explicitly authorized.
4. A client-side badge, hidden menu item, route guard, or DTO mapper is not an authorization boundary.
5. Admin's broad operational permissions do not justify bypassing server authorization, audit, or scope validation.
6. Member portal notifications must be limited to the authenticated member; staff notifications must be limited to the authenticated staff role/recipient rules.
7. The finance badge cannot be migrated until `fin(m)` inputs, membership status rules, fund semantics, and complete-snapshot behavior are documented and tested.
8. The current Admin Intelligence exact-count path remains separate and unchanged. Exact counts do not grant permission to read records.

## Consistency, freshness, and action semantics

- All values in one bootstrap should carry a shared `asOf`/snapshot identifier or clearly declare that they are independently sampled. Do not imply cross-table transactional consistency when the source cannot guarantee it.
- The current 17-table load uses separate keyset reads and is not a transaction-wide snapshot. A future shell summary must document its own consistency guarantee.
- After notification read actions, refresh or update only from a confirmed server result. Do not optimistically mark a notification read as persisted.
- Theme/sound preferences may be local presentation settings, but moving them requires confirming current persistence and multi-device expectations.
- Backup metadata must be supplied by a trusted backup process; absence of a row is not proof that no backup exists.
- Counts must be exact for the stated scope, or labelled estimates. The current UI uses exact integer counts; do not silently change semantics.

## Test gates before implementation

- Loaded zero versus not-requested, loading, denied, and failed for every field.
- Expired/revoked session and profile-role mismatch.
- Each role across all four tambons, central/non-central fund scope, and explicit permission overrides.
- Member notification isolation; staff role/all notification isolation.
- Pending-application and active-claim count parity with a complete authorized baseline.
- Finance badge parity against `fin(m)` across statuses, funds, payment/levy conditions, and missing/denied inputs.
- Stale snapshot, concurrent refresh, retry, and partial response behavior.
- Notification read-one/read-all success and failure.
- No cross-tambon/fund aggregate leakage.
- No badge or footer value becomes zero/default after a failed or denied read.

Use disposable JWT/RLS fixtures. Do not use Production records as test fixtures.

## Work sequencing

1. Keep the existing full load and current shell untouched.
2. Verify the exact source and ownership of each proposed bootstrap field, especially backup metadata and presentation preferences.
3. Specify a server-authorized, minimized DTO and its RLS/RPC/Edge Function boundary; this requires separate explicit approval before any database or server-side implementation.
4. Add contract tests and disposable JWT/RLS tests before wiring a UI.
5. Only after the contract is implemented and validated should a low-risk read-only page be reconsidered.
6. Do not start with finance, membership, applications, claims, audit, reports, or Admin Intelligence.

## Explicitly unchanged

- No runtime changes to `index.html`.
- No Supabase schema, migration, RLS, Auth, Storage, Edge Function, or real-data changes.
- No changes to the existing 17-table `V67Adapter.load()` behavior.
- No Vercel Preview, deployment, or Production changes.
- No merge or approval of future server-side changes is implied.
