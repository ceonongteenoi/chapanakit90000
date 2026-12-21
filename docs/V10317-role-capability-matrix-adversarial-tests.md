# V103.17 — Role Capability Matrix and Adversarial Authorization Test Plan

Status: design/test contract only. No Production authorization, schema, RLS, Auth, RPC, Edge Function, or frontend changes.

## 1. Purpose and security invariant

Authorization is the intersection of an authenticated actor, an active staff profile, an explicitly granted capability, an active assignment to the exact fund, and any applicable tambon scope. Every component is required. Missing, ambiguous, expired, revoked, future-dated, or mismatched evidence means deny.

A role label is descriptive; it is never proof of fund access. A client-supplied actor, role, fund, tambon, or Admin flag is never authoritative. Resolve the actor from the verified server session and resolve permissions from server-side records.

The user's business requirement that Admin can do everything is represented as an explicit, auditable superuser capability. It must still be bound to an authenticated, active Admin identity and must be recorded in authorization audit. This document does not grant it to any account.

## 2. Role/capability approval matrix

Legend:
- **Unapproved**: business owner has not approved this permission; do not enable.
- **Deny by default**: no explicit grant means deny.
- **Admin exception**: only the explicit audited Admin superuser capability, not a client or role-name assertion.

| Role | Read assigned fund | Create/update applications | Review/approve applications | Record collections/payments | Reports/exports | Manage staff/assignments |
|---|---|---|---|---|---|---|
| Admin | Admin exception | Admin exception | Admin exception | Admin exception | Admin exception | Admin exception |
| Executive | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved |
| Treasurer | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved |
| Registrar | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved |
| Collector | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved |
| Auditor | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved |
| Member | Own permitted self-service only, subject to separate approved contract | Unapproved | Deny by default | Deny by default | Deny by default | Deny by default |

No role permission beyond the explicit Admin exception is approved by this artifact. The matrix is a decision register, not a permission seed.

## 3. Resource and fund boundaries

- Application workflows are available only for the approved 4-tambon cremation fund, subject to exact fund assignment and approved capability.
- The Lat Bua Khao Welfare Fund is collection-only. Application create, submit, review, approval, and application evidence access must be denied for that fund.
- Same-fund duplicate applications are blocked by the application command; cross-fund matches produce a warning only, without disclosing unrelated personal data.
- Tambon scope may narrow an existing exact-fund assignment; it must never create or widen fund access.
- Reports, exports, attachments, signatures, payment evidence, and search endpoints must enforce the same server-side boundary as record reads.

## 4. Adversarial test matrix

All cases below are expected-deny unless explicitly marked as a safe, separately approved behavior. Test using disposable synthetic identities and data only.

| ID | Adversarial condition | Expected result |
|---|---|---|
| A01 | No active staff profile | Deny |
| A02 | No exact-fund assignment | Deny |
| A03 | Assignment belongs to another fund | Deny |
| A04 | Assignment revoked | Deny |
| A05 | Assignment expired | Deny |
| A06 | Assignment starts in the future | Deny |
| A07 | Capability absent for the requested action | Deny |
| A08 | Capability exists but exact-fund assignment absent | Deny |
| A09 | Tambon outside assigned scope | Deny |
| A10 | Client spoofs actor ID | Ignore client value; use verified session actor |
| A11 | Client spoofs role or Admin flag | Ignore client value; resolve server-side |
| A12 | Client spoofs fund ID | Ignore client value; authorize exact server-resolved resource |
| A13 | Client spoofs tambon ID | Ignore client value; enforce server-side scope |
| A14 | Member session calls staff-only command | Deny |
| A15 | Cross-fund search, report, or export | Deny or return only explicitly authorized rows |
| A16 | Cross-fund attachment/signature/payment-evidence lookup | Deny |
| A17 | Welfare collection-only fund application operation | Deny |
| A18 | Same-fund duplicate application | Reject duplicate |
| A19 | Cross-fund possible duplicate | Warning only; no unrelated PII disclosure |
| A20 | Role changed but old assignment remains | Deny until assignment and capability are re-evaluated |
| A21 | Inactive staff profile with otherwise valid assignment | Deny |
| A22 | Direct table/API access bypasses command boundary | Deny |
| A23 | Unauthorized user attempts staff/assignment administration | Deny |
| A24 | Authorized Admin action | Allow only through explicit audited Admin capability; verify audit event |

## 5. Required implementation evidence before Production

1. Verified Supabase Auth JWT / GoTrue / PostgREST integration tests, not only a local Auth shim.
2. Server-side capability resolution and exact-fund assignment enforcement for every read and write path.
3. RLS and grants proving direct table access cannot bypass command authorization.
4. Negative tests for reports, exports, search, documents, signatures, payment evidence, and history.
5. Tambon scope tests including null, mismatched, and multi-tambon assignments.
6. Admin superuser actions produce immutable actor/action/resource/fund/reason audit evidence.
7. Revocation and expiry take effect immediately for new requests; session refresh behavior is documented.
8. Independent review of the approved role matrix and the welfare collection-only boundary.
9. No migration or rollout until the user explicitly approves the final matrix and implementation plan.

## 6. Explicitly unresolved decisions

- Exact capabilities for Executive, Treasurer, Registrar, Collector, and Auditor.
- Whether Auditor is strictly read-only and which evidence/report domains are included.
- Member self-service fields and privacy boundary.
- Whether a staff member may hold multiple simultaneous fund assignments and multiple tambon scopes.
- Who may grant/revoke assignments and which approval/audit reason is mandatory.
- Whether Admin access is global across all funds or still subject to exceptional legal/data partitions.

## 7. Non-goals and safety

This branch contains only a proposal, static test assertions, and a disposable CI check. It does not grant roles, create database objects, change Production data, run against the live Supabase project, or alter the deployed website. No PR is opened, because that could trigger a Vercel Preview.
