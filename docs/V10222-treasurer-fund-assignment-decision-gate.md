# V102.22 — Treasurer Fund Assignment Decision Gate

## Status

Repository-only authorization design audit. This document does not create a fund-assignment model, change any role or permission, modify RLS/Storage/Edge Functions, read or write Production data, or authorize Preview, Merge, or deployment.

## Source facts established

The reviewed V67 profile model stores one `tambon_id`, one `app_role`, and `permission_overrides` per user. The reviewed fund model stores `tambon_id` and `is_central` on each fund. No per-user-to-fund assignment relation is present in the reviewed schema.

The effective Treasurer payment UPDATE policy in `20261201011426_v70_scope_payments_claims_member_funds_and_levy_items.sql` checks that the payment's member belongs to the Treasurer's profile tambon. It does not join the payment's `fund_id` to a per-user fund assignment and does not require the payment fund to be non-central.

The reviewed member-fund and fund write policies do constrain Treasurer actions to funds in the profile tambon with `is_central = false`. This does not establish a per-user fund assignment model for payment-proof operations.

## Why the distinction matters

A tambon scope is not equivalent to an individual fund assignment. A Treasurer may be able to act on more than one non-central fund in the same tambon under current policy. Central funds are a separate category and must not be implicitly included by a tambon match.

The normalized payment-proof endpoint must derive the payment's member, fund, tambon, and central status from canonical database rows. It must not trust client-supplied `fund_id`, `tambon_id`, role, or assignment claims.

## Decision options — not yet selected

### Option A — Tambon-wide non-central scope

A Treasurer may access proofs for every active non-central fund whose `tambon_id` matches the Treasurer's active profile `tambon_id`. Central funds remain denied. This is simpler and aligns with the existing fund/member-fund Treasurer policy predicates, but it is not an individual fund assignment.

### Option B — Explicit per-user fund assignments

Create an authoritative user-to-fund assignment relation, managed by Admin. Treasurer proof access is limited to explicitly assigned active funds. Central funds require explicit assignment and a separate capability if they are to be included. This gives precise isolation but requires a reviewed schema, lifecycle, admin UI, migration/backfill policy, and RLS/Edge Function tests.

### Option C — Explicit group/portfolio assignment

Assign users to named fund portfolios or operational groups, then resolve those groups to active funds server-side. This can model shared responsibilities but introduces an additional authorization layer and requires lifecycle/audit controls for group membership and fund membership.

## Safe default until selected

- Admin retains cross-tambon and cross-fund authority, with mandatory reason and immutable audit for exceptional cross-scope actions.
- Treasurer payment-proof access remains denied until the scope model is selected and implemented.
- Do not treat the current tambon-based payment UPDATE policy as proof of an individual fund assignment.
- Do not grant Treasurer access to central funds based only on tambon equality.
- Collector, Executive, Auditor, Registrar, and Member proof permissions remain governed by their separate unresolved decisions.
- No new second-approver requirement is introduced.

## Required tests after a decision

Use synthetic actors and funds only. Verify:
1. same-tambon but unassigned fund behavior matches the selected model;
2. cross-tambon fund access is denied for Treasurer;
3. central-fund access is denied unless the selected model explicitly authorizes it;
4. inactive or revoked assignments stop access on the next request;
5. client-supplied fund/tambon/role/assignment values cannot widen scope;
6. Admin cross-scope actions require reason and append an immutable audit event;
7. permission overrides cannot bypass the selected scope boundary.

## Release gate

This is a decision record, not an implementation. Production remains NO-GO for normalized payment-proof rollout until the remaining business decisions are resolved and isolated Supabase integration tests pass. No Merge, Preview, or Deploy is requested.
