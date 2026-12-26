# V103.89 — Audited application list/summary DTO

**Status:** disposable PostgreSQL contract candidate only. No live migration, Supabase schema change, Edge Function deployment, or frontend integration.

## Purpose

The existing V67Adapter still reads the full \`applicant_data\` JSONB. The V103.88 review DTO provides an on-demand detail contract, but the application archive and dashboard also need a narrow list contract before the broad read can be removed.

## Candidate RPC

\`public.v10389_read_application_list_dto(request_id, tambon_filter, limit)\`

- Derives actor identity only from \`auth.uid()\`.
- Rechecks current active profile and \`applications_read\` permission on every call.
- Allows Admin to request all tambons or a specific tambon.
- Allows Registrar only within the Registrar's assigned tambon; a supplied different tambon is denied.
- Excludes Treasurer and inactive/missing profiles.
- Appends allow/deny audit events, while keeping the audit table inaccessible to API roles.
- Returns a bounded list DTO: application ID/number/status, tambon, timestamps, applicant display name, ID last-four, fund count and beneficiary count.
- Does not return full ID, phone, date of birth, address, beneficiary details, attachments, signature, OCR, health data, or arbitrary JSON.

## Test coverage

Disposable PostgreSQL runtime tests cover Admin all-tambon listing, same-tambon Registrar scope, cross-tambon filter denial, Treasurer denial, audit events, and field-leakage assertions.

## Limitations

- Fixture only; the role permission column and RPC are not a claim about the live Supabase schema.
- No real Supabase Auth/PostgREST/Edge Function integration has run.
- No frontend consumer has been switched to this DTO.
- Search by phone, DOB, or full ID must use a separate purpose-bound and audited verification endpoint, not expand the list DTO.
- Do not merge, deploy, or alter live data/schema without separate approval.
