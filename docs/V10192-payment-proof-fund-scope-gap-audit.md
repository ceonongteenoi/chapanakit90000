# V101.92 — Payment proof fund-scope gap audit

Status: source-derived audit and static regression tests only. No authorization policy or Production behavior is changed.

## Verified schema facts

- v67_profiles stores one tambon_id and role per user; the reviewed core profile table has no fund-assignment relation or fund-scope array.
- v67_funds stores tambon_id and is_central independently.
- v67_payments stores a nullable fund_id and a member_id.
- The V70 normalized-document INSERT policy checks parent tambon for Registrar and Treasurer, but does not verify that the parent fund is assigned to the acting Treasurer.
- A tambon match is not equivalent to a fund assignment. Central funds and funds without a tambon_id need an explicit policy rather than an implicit bypass.
- These are source findings, not proof that a specific user accessed another fund or that all migrations are applied in Production.

## Risk statement

A Treasurer assigned to one tambon may satisfy a tambon-only parent check for a record in a fund not assigned to that Treasurer, if the parent tambon matches. A central fund or null fund_id may create additional ambiguous cases. This is a policy-design gap, not evidence of an exploit or observed unauthorized access.

## Required payment proof authorization predicate

Any future server-side operation should resolve the payment row by UUID and derive payment.member_id, the member's tambon relationship, payment.fund_id and fund state, actor's active profile/role/permissions/explicit fund assignment, and payment lifecycle state.

Allow a non-Admin only when the actor has the required finance permission AND the exact fund is within their explicit assignment AND the applicable tambon scope matches. A null fund_id, central fund, missing assignment, inactive fund, or mismatched tambon must fail closed unless an explicit approved rule covers that case.

Admin retains broad authority across all four tambons and central funds, with reason and audit for cross-scope correction or destructive lifecycle actions. This preserves the user's stated Admin-wide authority without granting equivalent scope to other roles.

## Proposed assignment model for evaluation

Evaluate a dedicated profile-to-fund assignment relation with active/effective dates and an audit trail, rather than treating profile.tambon_id as a substitute for fund assignment. The relation must support staff assigned to more than one fund and distinguish central funds from local funds. Design candidate only; no table or policy is created by this audit.

## Runtime acceptance matrix

- Treasurer assigned to Fund A can access Fund A payments within assigned tambon.
- Treasurer assigned to Fund A is denied Fund B, even when both funds share the same tambon.
- Treasurer with no fund assignment is denied all non-Admin payment proof operations.
- Collector receives no implicit fund scope from fin.receive; each assigned fund is checked independently.
- Central fund access is denied unless an explicit central-fund assignment exists.
- Null payment fund_id fails closed for non-Admin.
- Cross-tambon and cross-member requests are denied.
- Admin cross-fund and cross-tambon actions are allowed only with reason and audit where exceptional/corrective.
- Metadata SELECT and Storage signed download use the same payment-derived fund predicate.
- Permission overrides true/false/malformed and inactive profiles are tested with real JWTs.

## Decisions still needed

- Whether Collector and Treasurer use the same fund-assignment model or different assignment classes.
- Whether central funds can be assigned to local staff at all.
- Whether fund assignments are effective-dated and how historical payments are evaluated after reassignment.
- Whether a payment with null fund_id is invalid legacy data or a supported special case.
- Whether Auditor is globally scoped or assigned to funds/tambons.

## Safety boundary

No SQL migration, RLS policy, Storage policy, bucket setting, Edge Function, Auth setting, secret, application code, Storage object, or Production data is changed. No Vercel Preview or deployment is performed.