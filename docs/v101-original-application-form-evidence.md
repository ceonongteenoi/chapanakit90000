# V101.24 — Original Application Form Evidence Register

## Status and release boundary

Repository-only evidence register and static regression tests. This change does not alter schema, RLS, Auth, Edge Functions, frontend behavior, member data, or application data.

No Supabase writes/migrations, no Edge Function deployment, no paid resources, no Vercel Preview, no Production deployment, and no merge.

## Source inspected

Library source file: `ใบสมัครกลุ่ม4ตำบลฉบับท่ี32569_202608081030_48117.pdf`

- Two-page original application form, edition `ใบสมัครฉบับที่ 3/2569 (กรณีพิเศษ)`.
- Page 1 explicitly names `กลุ่มฌาปนกิจ 90,000 บาท 4 ตำบล`.
- Page 1 states an application window from 1 August 2569 through 31 January 2570.
- Page 2 contains the associated membership criteria, payment rules, benefit schedule, exclusions and claim-document requirements.
- This is direct documentary evidence that this specific special-case form belongs to the named four-tambon funeral group.

No applicant names, national ID numbers, beneficiary details, addresses, telephone numbers, signatures or other member-level personal data are copied into this repository.

## What this evidence establishes

1. The named special-case application form is for `กลุ่มฌาปนกิจ 90,000 บาท 4 ตำบล`.
2. The form is edition `3/2569`, marked `กรณีพิเศษ`.
3. The printed application period is 1 August 2569–31 January 2570.
4. The form has two sides/pages and contains both application fields and the governing rules printed on the reverse.

## What this evidence does not establish

- It does not identify a database `fund_id`; the printed group name is not a database key.
- It does not prove that every historical or future application type belongs to this group.
- It does not establish a mapping for any other fund, including the welfare fund.
- It does not prove that the printed application window was extended or that this edition is the currently authorized form after its stated end date.
- It does not reconcile existing application rows or membership records to this fund.
- It does not confirm the proposed duplicate-blocking statuses or resubmission rules.

Therefore, record this as one verified form-to-named-group evidence entry, not as a complete application-type-to-fund mapping table. Do not backfill `fund_id` from this evidence alone unless an authorized fund-register mapping independently confirms the database key.

## Required next evidence

Before a production mapping can be approved, obtain or verify:
- the current authoritative fund register showing each fund's stable identity and database mapping;
- every distinct approved application form/edition and its owning fund;
- the effective dates and supersession history for each form;
- an authorized reconciliation decision for legacy applications whose fund cannot be proven from source records.

## Release gate

Application writes remain disabled until all application types are mapped to verified fund identities, legacy rows are reconciled without guessing, and the previously documented authorization, privacy, idempotency and atomic-write gates are approved and tested on isolated staging.
